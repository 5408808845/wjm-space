# 代码和数字资产来源

**[MIT 许可范围](../LICENSE)** 包括本仓库发布的 wjm-space 原创代码及全部原创美术。天衡级 TH-07 的[游戏模型](../engine/wjm/tianheng.wjm)、建模脚本与其生成的原创网格、贴图、材质均可修改、商用和再分发，请随副本或实质性部分保留版权和许可声明。下表中属于上游、外部作者或供应商的内容仍按其各自条款使用。

**[Deep Space / Eray114514](https://github.com/Eray114514/Deep-Space)** 及其贡献者提供原有游戏和 WebGPU 渲染代码。基线提交为 [c82f8b1](https://github.com/Eray114514/Deep-Space/tree/c82f8b1737ed01c160a1f4d3a891af646fc91ed6)。本项目沿用并修改了 `engine/src`、`engine/index.html` 和 `engine/style.css`。请保留[原许可证](../engine/LICENSE)和[第三方声明](../engine/THIRD_PARTY_NOTICES.md)。原作者未参与本分支的发布审批。

| 内容 | 来源与使用范围 |
| --- | --- |
| 行星、星系与空间站、HALCYON、镇海船坞、漫游车、角色和道具 | 来自 Deep Space 的 [assets](https://github.com/Eray114514/Deep-Space/tree/c82f8b1737ed01c160a1f4d3a891af646fc91ed6/assets) 和 [worlds](https://github.com/Eray114514/Deep-Space/tree/c82f8b1737ed01c160a1f4d3a891af646fc91ed6/worlds) 及其生成代码。此仓库不附带这些模型和贴图。 |
| 地表、树皮、飞船舱室与金属表面 | 上游的 CC0 纹理来自 Poly Haven 和 ambientCG，逐项出处见 [地表](https://github.com/Eray114514/Deep-Space/blob/main/assets/surfaces/SOURCES.md)、[空间站](https://github.com/Eray114514/Deep-Space/blob/main/assets/station/SOURCES.md)、[舱内道具](https://github.com/Eray114514/Deep-Space/blob/main/assets/props/halcyon/SOURCES.md)和[船坞](https://github.com/Eray114514/Deep-Space/blob/main/assets/zhenhai/SOURCES.md)。[部分植物](https://github.com/Eray114514/Deep-Space/blob/main/assets/plants/SOURCES.md)由上游程序生成。 |
| Quixel Megascans | 上游在地层、岩石、树皮、植物目录中引用 Fab 资源。此仓库不附带扫描包，离线运行使用本地回退材质。 |
| 原版飞船与环境音效、字体 | 31 个[音效](https://github.com/Eray114514/Deep-Space/blob/main/assets/audio/sfx/SOURCES.md)由上游记录为 OpenAI Sound 生成。Barlow 系列字体来自 The Barlow Project Authors。音乐与电台录音不随仓库及本地打包脚本发布。 |
| 天衡级 TH-07 | WJM-Space 原创。由 [舰体设计](../tools/tianheng.py) 和 [Blender 建模、纹理及烘焙工具](../tools/shipyard.py) 生成。仓库提供 [游戏模型](../engine/wjm/tianheng.wjm)。舰身、舰载艇、灯光与材质均由脚本构造，未使用其他游戏的网格或贴图。 |
| 本地尘世级美术原型 | 项目提供的 `Hel-Titanium.blend`，关联模型 `Hel-22852.glb`。原始作者、再分发与商业授权待核实。未上传 Blender 工程、贴图、网格、烘焙文件或渲染图。 |
| 图形与脚本运行库 | Dawn/Tint、Microsoft DXC、Node.js、Three.js、meshoptimizer、NVIDIA Streamline/DLSS 等分别遵循各自许可。参考 [licenses](../licenses)、[依赖清单](../runtime/package-lock.json)及构建时生成的声明。 |

## 重建天衡级

运行游戏直接读取仓库自带的模型。要修改美术，在仓库根目录以 Blender 5.3 运行以下命令。

```powershell
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P tools/tianheng.py -- --save --export --rays 24 --view bow stern dock
node tests/tianheng-asset.mjs
```

生成的工程为 `artifacts/Tianheng-III/TH-07.blend`，已打包材质贴图。导出会替换 `engine/wjm/tianheng.wjm`。按米建模，舰首朝游戏局部 −Z。三个距离档共用材质和顶点数据，推进光晕使用模型导出的喷口位置。侧舷机库和舰载艇用于表现比例，暂未开放实体停靠。

## 本地挂接

准备上述版本的本地 Deep Space 工作副本，需要其中的 `assets`、`vendor`、`worlds`。只需保留音频中的 `assets/audio/sfx`。在仓库根目录执行 `pwsh -File tools/attach-assets.ps1 -Upstream ..\Deep-Space`。脚本只创建本地目录联接，不覆盖现有目录。可用 `pwsh -File tools/build.ps1 -Upstream ..\Deep-Space` 一次完成构建和挂接。

如有获准使用的匹配美术工程，在 Blender 后台用 `tools/export-carrier.py` 导出，然后将 `data/titanium.wjm`、`data/titanium.maps` 复制到 `engine/wjm`，用 `tools/hull-occlusion.py` 在 Blender 内烘焙 `titanium.ao`。三份文件应来自同一次导出。文件齐全时额外加载尘世级。

本地打包目录仅供开发测试。源码公开不代表资产已经获得商业发行授权。
