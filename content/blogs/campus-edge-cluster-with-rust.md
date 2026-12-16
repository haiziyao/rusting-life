+++
title = "xjtu-olympus：用 Rust Workspace 搭一套校内边缘转发架构"
date = 2026-12-14
description = "解决校外无法直连校园专网接口的痛点：Atlas 云端调度、Hermes 校内节点上报转发、Charon 客户端透明降级路由。"
[taxonomies]
tags = ["rust", "network", "edge", "architecture"]
+++

做校园工具项目时经常撞到一个绕不开的限制：部分关键接口（例如学籍刷新、内网课表服务）**仅在校园网内可达**。一旦同学放假离校且本地 Token 过期，客户端就会因为连不上内网而直接报错。

为了把这个问题优雅地工程化，我用 Rust Workspace 搭了一套轻量级的三层边缘转发架构 `xjtu-olympus`。

## 三模块拆分（Rust Workspace）

整套系统按职责拆成三个边界清晰的 crate，避免把调度逻辑、节点守护和客户端路由糊在一团：

```text
xjtu-olympus/
├── Cargo.toml
└── crates/
    ├── atlas/   # 云端注册中心与节点健康调度
    ├── hermes/  # 校内常驻节点，定时心跳并执行受控转发
    └── charon/  # 客户端透明路由：直连 -> 边缘节点 -> WebVPN 降级
```

### 各模块职责边界

| Crate | 部署位置 | 核心职责 |
| :--- | :--- | :--- |
| `atlas` | 公网云服务器 | 维护活跃校内节点列表、健康检查、按延迟与负载下发可用节点 |
| `hermes` | 校园网内机器 | 维持心跳注册、校验请求白名单、代理访问内网目标接口 |
| `charon` | 桌面 / 移动客户端 | 封装统一请求入口，自动完成三段式网络探测与降级 |

## 把网络可达性当成一等公民策略

过去最容易写出的烂代码，是在每个业务请求处塞满 `if timeout { retry_with_vpn() }`。在 `charon` 里，我们把路由降级抽象成了一条清晰的状态机管道：

```rust
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RouteStrategy {
    /// 处于校园网内，直接请求目标服务
    Direct,
    /// 通过 Atlas 分配的 Hermes 校内边缘节点转发
    EdgeRelay,
    /// 兜底走学校官方 WebVPN 隧道
    WebVpnFallback,
}

pub fn default_fallback_chain() -> [RouteStrategy; 3] {
    [
        RouteStrategy::Direct,
        RouteStrategy::EdgeRelay,
        RouteStrategy::WebVpnFallback,
    ]
}
```

### 配置驱动，拒绝硬编码

所有节点端口、心跳间隔、探活超时与允许转发的域名白名单全部通过 TOML 配置文件加载：

```toml
[hermes]
node_id = "dorm-east-01"
atlas_endpoint = "https://atlas.example.edu/v1/heartbeat"
heartbeat_interval_secs = 15
request_timeout_ms = 3500
allowed_hosts = ["hello.xjtu.edu.cn", "ehall.xjtu.edu.cn"]
```

> 把网络可达性抽象为独立路由层之后，上层业务代码根本不用关心用户此刻是在图书馆、宿舍还是在千里之外的家里。

## 下一步演进方向

- 给 `hermes` 补上按域名的熔断器（Circuit Breaker），避免某个上游校园接口抖动拖垮整台节点；
- 引入基于延迟滑动窗口的加权节点选择，让 `atlas` 自动避开晚高峰拥塞出口；
- 在客户端暴露只读诊断面板，一眼看清当前命中了哪条路由通道。
