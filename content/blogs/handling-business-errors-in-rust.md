+++
title = "用 AI 写 Rust 踩过最大的坑：满屏 anyhow！今天才懂正确打开方式"
date = 2026-12-16
description = "拆解 garde、nutype、thiserror 与 anyhow 在业务代码里的四层分工：入口统一核验、常用属性焊进类型系统、显式领域错误与顶层因果链。"
[taxonomies]
tags = ["rust", "thiserror", "anyhow", "architecture"]
+++

之前跟着 AI 写 Rust，不管是写底层库还是写业务服务，函数返回值一律无脑 `anyhow::Result<T>`。写原型的时候确实爽，一路 `?` 畅通无阻；直到项目超过几千行，真正的痛苦才开始浮现：

- 调用方根本没法 `match` 具体错误分支，只能靠 `downcast_ref` 碰运气；
- HTTP 入口不知道该返回 `400 Bad Request`、`409 Conflict` 还是 `500 Internal Server Error`；
- 业务代码里到处塞满防御性的 `if amount <= 0 { return Err(anyhow!("...")) }`。

后来系统复盘了一遍 Rust 生态里最顺手的错误处理组合，才发现 **`garde`、`nutype`、`thiserror`、`anyhow` 根本不是互相替代，而是四层接力**。

## 四层分工总览

| 层级 | 推荐库 | 核心职责 | 底层机制 |
| :--- | :--- | :--- | :--- |
| 入口边界校验 | `garde` | 配置文件、表单、API DTO 一次性核验，把所有非法字段一次报全 | Derive 宏 + 树状 `Report` |
| 领域值对象 | `nutype` | 把金额、端口、邮箱、非空字符串等不变量焊死在类型系统里 | 属性宏封装私有字段（零运行时开销） |
| 核心业务错误 | `thiserror` | 表达有业务语义的失败（余额不足、库存锁冲突、上游超时） | 编译期生成 `Display` / `Error` |
| 顶层应用入口 | `anyhow` | 只放 `main`、CLI 入口或任务顶层，负责万能 `?` 与上下文因果链 | 运行期瘦指针类型擦除 |

> 处理错误的最高境界，不是在业务函数里写更多 `if`，而是把类型设计到让非法值在内存里根本造不出来。

## 第一层：用 `garde` 在入口一次把账算清

当外部 JSON 请求或 `config.toml` 进来时，最忌讳遇到第一个字段非法就 `return Err(...)`，让调用方改一次提交一次像挤牙膏。

`garde` 允许用声明式属性给输入结构体标好规则，一次校验吐出完整的字段级错误报告：

```rust
use garde::Validate;

#[derive(Debug, Validate)]
pub struct CreateOrderRequest {
    #[garde(length(min = 1, max = 64))]
    pub user_id: String,

    #[garde(range(min = 1, max = 100_000))]
    pub amount_cents: i64,

    #[garde(email)]
    pub notify_email: String,
}

pub fn parse_order(req: CreateOrderRequest) -> Result<CreateOrderRequest, garde::Report> {
    req.validate()?;
    Ok(req)
}
```

### 为什么不在业务层继续用 `garde`？

因为 `garde` 只在**系统边界**发挥威力：校验通过的原始 `String` 或 `i64` 依然只是裸类型，一旦传进深层业务逻辑，编译器并不知道它已经被校验过。这就需要第二层接棒。

## 第二层：用 `nutype` 让非法值造不出来

如果某个概念在业务里反复出现——比如转账金额（必须 `> 0`）、监听端口（`1..=65535`）、去空格后的非空用户名——直接用 `nutype` 把它锁进 Newtype：

```rust
use nutype::nutype;

#[nutype(
    validate(greater = 0),
    derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)
)]
pub struct TransferAmount(i64);

#[nutype(
    sanitize(trim),
    validate(not_empty, len_char_max = 32),
    derive(Debug, Clone, PartialEq, Eq)
)]
pub struct AccountId(String);
```

现在再看核心转账函数的签名：

```rust
pub fn transfer(
    from: &mut Account,
    to: &mut Account,
    amount: TransferAmount,
) -> Result<Receipt, TransferError> {
    if from.balance < amount.into_inner() {
        return Err(TransferError::InsufficientBalance {
            available: from.balance,
            requested: amount.into_inner(),
        });
    }

    from.balance -= amount.into_inner();
    to.balance += amount.into_inner();
    Ok(Receipt::new(from.id.clone(), to.id.clone(), amount))
}
```

### 带来的直接收益

1. **彻底删除防御性判断**：只要能构造出 `TransferAmount`，编译器就保证它一定大于 `0`。
2. **零运行时额外成本**：`TransferAmount(i64)` 在内存布局上就是一个普通 `i64`。
3. **API 自文档化**：函数签名本身就是最诚实的契约，不会把 `user_id` 和 `order_id` 两个 `String` 传反。

## 第三层：用 `thiserror` 精准建模领域错误

库代码和核心业务模块应该返回强类型的错误枚举。调用方可以清晰地决定哪些错误要重试、哪些要映射成 `409 Conflict`、哪些要触发告警：

```rust
use thiserror::Error;

#[derive(Debug, Error)]
pub enum TransferError {
    #[error("余额不足: 可用 {available} 分，请求 {requested} 分")]
    InsufficientBalance { available: i64, requested: i64 },

    #[error("账户 {0} 已被冻结")]
    AccountFrozen(String),

    #[error("账本持久化失败")]
    Storage(#[from] sqlx::Error),
}
```

相比满屏 `anyhow::Error`，`TransferError` 让路由层可以写出极其干净的映射：

```rust
impl TransferError {
    pub fn status_code(&self) -> u16 {
        match self {
            Self::InsufficientBalance { .. } => 409,
            Self::AccountFrozen(_) => 403,
            Self::Storage(_) => 500,
        }
    }
}
```

## 第四层：把 `anyhow` 留给真正的顶层入口

并不是说 `anyhow` 不能用——它恰恰是**应用程序最外层**（`main.rs`、CLI 命令、后台一次性脚本）的绝配。在顶层你不需要再 `match` 细分错误，只需要用 `.with_context(...)` 把人类可读的因果链串起来打进日志：

```rust
use anyhow::{Context, Result};

fn main() -> Result<()> {
    let cfg = load_config("config.toml")
        .with_context(|| "启动失败：无法加载主配置文件 config.toml")?;

    bootstrap_server(cfg)
        .with_context(|| "服务运行时异常退出")?;

    Ok(())
}
```

## 实战落地清单

下次写新 Rust crate 或让 AI 协助生成业务代码时，可以直接把下面四条放进约束里：

1. **库 crate / `domain` 层禁止引入 `anyhow`**，所有对外暴露的错误必须使用 `thiserror` 枚举；
2. **入口 DTO 校验交给 `garde`**，并在转换层把字段提升为领域类型；
3. **高频核心值对象交给 `nutype`**，把不变量提前到构造期；
4. **只有 `bin` 入口与测试代码才用 `anyhow::Result`**，并且每跨越一个重要步骤都补上 `.context(...)`。

结构理顺之后，Rust 编译器就不再是跟你较劲的“借用检查保安”，而是帮你兜底整个业务不变量的超强搭档。
