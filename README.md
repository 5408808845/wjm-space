# wjm-space · Windows x64 / Direct3D 12

本项目基于 **[Deep Space](https://github.com/Eray114514/Deep-Space)** 开发，原作者为 **Eray114514 和贡献者**。WebGPU 场景、WGSL 着色器、模拟和交互代码来自[上游源码](https://github.com/Eray114514/Deep-Space/tree/c82f8b1737ed01c160a1f4d3a891af646fc91ed6/src)，本分支为 Windows 和 D3D12 做了修改。详见[原项目许可](engine/LICENSE)、[第三方声明](engine/THIRD_PARTY_NOTICES.md)和[数字资产清单](docs/ASSETS.md)。本项目独立维护。

## 从源码构建

在 Windows x64 上安装 Visual Studio 2022 的 C++ 桌面开发工具、Windows SDK、Node.js 24.16.0 x64、Python 3.12 和 PowerShell 7。请在仓库根目录执行以下命令。

```powershell
pwsh -File tools/build.ps1
```

脚本校验 Dawn 和 NVIDIA Streamline 压缩包，编译 HLSL、原生模块和 EXE，再运行导航回归。GitHub Actions 使用同一脚本。构建机不需要显卡或场景资产。CI 只验证源码构建，不上传游戏包。

本地游玩需要已取得使用权的 Deep Space 场景文件。将下方路径换成本地副本，按[资产指南](docs/ASSETS.md)挂接，然后运行游戏。

```powershell
pwsh -File tools/attach-assets.ps1 -Upstream ..\Deep-Space
.\wjm-space.exe
```

请保留完整目录，安装显卡驱动和 Visual C++ x64 运行库。首次启动会缓存着色器与地形。公开版本包含原创旗舰天衡级 TH-07，长 10 km，配备 16 个推进喷口。舰体、纹理和三档细节均可用 [Blender 脚本](tools/tianheng.py) 重建，详见[美术来源与构建](docs/ASSETS.md)。如另有完整的本地尘世级导出，两舰会同时在空间站附近巡航。

## 低空飞行与 DLSS 验证

按 F2 查看实际渲染帧率、显示帧率、内部分辨率和帧生成状态。质量、均衡、性能各自采用 Streamline 返回的推荐分辨率。极高体积云开启时，默认的「DLSS 联动云采样」还会在均衡与性能档减少每帧新追踪的云光线，保留完整的时序历史。云边缘可能稍软，可在画面设置关闭联动。「云层高精度采样」优先。

下面的测试进入林海山谷，显示正常飞行界面，轮换三档并回到质量档。每档预热后采样，单独记录渲染、超分和呈现计数，再用真实导航器反复估算航线。使用独立测试存档，结果写入 `artifacts`。

```powershell
.\wjm-space.exe --verify --visible --scenario=excursion --slot=qa-dlss --tag=dlss --places=canopy --compare --playHud --navigation --width=1920 --height=1080 --settle=18500 --audio
```

## 从天阙港出发

1. 回车进入菜单，开始游戏。开场可按住空格跳过。沿 A01 机库向前，Shift 加 W 快走。靠近坡道用 F 开门，登上小船，走到驾驶座旁按 F，坐稳后按 W 起飞。
2. 离港后按 T 引导接近天衡级。双舰时在小船上按 F9 切换引导目标。距离舰体 1.5 km 内按 B 登舰，再按 B 回到小船。小船支持舱内和跟随视角。旗舰提供三档外部视角，V 切换，右键拖动与滚轮观察舰体。
3. W 和 S 控制推力，Shift 加力，X 制动，A 和 D 偏航，Q 和 E 滚转。旗舰转向和减速有明显滞后，请提前留出距离。G 启动曲速，预热约 6.5 秒后继续加速，再按 G 退出。
4. M 打开星图，选择另一星系并用 X 设航线。回到飞行界面点按 J 充能约 8 秒后跳跃，蓄能中再按可取消。靠近行星和空间站时注意安全区提示。
5. F1 操作，Esc 暂停，P 摄影，F2 性能，F11 全屏，F12 截图。存档、设置、截图与日志位于 `%LOCALAPPDATA%\wjm-space`。画面异常时可从命令行用 `wjm-space.exe --quality=0 --frames=0 --width=1280 --height=720` 排查。

## 架构与状态

- Win32 窗口、原生 D3D12 设备、DXGI 交换链、Dawn/Tint、DXC、Streamline、Skia 界面。原项目 JavaScript 模拟、Three.js 场景和 WGSL 材质由内嵌 V8 运行，着色器通过原生后端编译。程序保留 WebGPU 风格接口。
- 默认请求 DLSS 超分、帧生成和 Reflex。可用倍数取决于设备和驱动。请以 F2 运行状态和日志为准。当前验证机为 RTX 4080 Laptop，实际验证范围为 2×。未接入 DLSS 5。
- 离线运行，未随包提供上游受限音乐、在线电台或远端素材。远端材质使用原有本地回退。不同 GPU 的兼容性、首次进入复杂地貌的帧时间、长时间存档与全部交互仍需扩大测试。
- 开发目录中执行 `tools\direct.cmd` 构建原生模块，`runtime\node.exe runtime\pack.mjs` 构建启动程序，`runtime\node.exe tools\package.mjs` 组装独立测试目录，追加 `--validate` 校验发行清单。构建依赖仅保留在开发目录。
- 自动驾驶回归可执行 `wjm-space.exe --verify --visible --cinema --extend=transfer --flight=engines --audio`，使用独立的测试状态，截图保存在工作副本的 artifacts 文件夹。测试窗口会在完成时关闭。

本作以 [Deep Space](https://github.com/Eray114514/Deep-Space) 为基础开发，原作者 Eray114514。请保留 [上游许可](engine/LICENSE)、[第三方说明](engine/THIRD_PARTY_NOTICES.md) 与 licenses 目录。本地尘世级原型的外部发行权尚未确认。
