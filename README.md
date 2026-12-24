# 🎄 手势圣诞树

[打开圣诞树](https://nniro691-sudo.github.io/christmas-tree/) · [手机扫码](https://nniro691-sudo.github.io/christmas-tree/qr.png)

![雪夜中的手势圣诞树](public/preview.jpg)

在手机或电脑浏览器打开链接，点击「开启手势」并允许使用摄像头。首次加载会显示进度，这时仍可触屏互动。等到出现「识别已就绪」，将一只手完整放在镜头前。眼睛图标旁亮起绿点表示已看到手。先张掌让星光散开，再握拳让圣树重聚。右上角音符可播放八音盒版《平安夜》。

摄像头预览默认隐藏。若没有绿点，点击右上角的眼睛图标检查取景。让手掌正对镜头，保持手指和手腕都在画面内。看到金色连线后可再点一次收起预览，手势识别会继续运行。想停用摄像头时请点击「关闭手势」。

| 画面效果 | 隔空手势 | 触屏手势 |
| --- | --- | --- |
| 星光散开 | 张开手掌，停留约半秒 | 双指张开 |
| 圣树重聚 | 握拳 | 双指合拢 |
| 转动圣诞树 | 左右挥手 | 单指横向滑动 |
| 绽放烟花 | 拇指与食指捏合，其余手指舒展 | 双指轻点或单击夜空 |

底部手势提示会在 5 秒后自动淡出。轻点画面即可唤回提示，这一次轻点只显示提示。提示显示时，点树身可以切换散开与聚合，点夜空可以放烟花，也可以直接点底栏按钮。隔空手势、拖动和双指操作随时可用。

车机请在停车后使用。隔空手势需要车机浏览器允许网页使用面向乘员的摄像头，还需支持 WebAssembly 和 WebGL。若浏览器不提供摄像头权限，可以使用触屏或底栏按钮。部分内置浏览器可能只接收单点触控。

## 隐私

摄像头和音乐默认关闭。手部识别在本机运行，不上传相机画面。点击「关闭手势」或将页面切到后台时，页面会释放摄像头。

## 本地运行与发布

在此目录使用 Node.js 22.12 或更高版本，执行 `npm ci`，再用 `npm run dev` 启动本地服务。

- `npm run build` 生成可部署的 dist 目录。
- `npm run pages` 生成 GitHub Pages 使用的 docs 目录。发布时一起提交源码和 docs。
- `npm run offline` 生成独立的「手势圣诞树.html」。离线版使用 DecompressionStream 解压内置模型和 WASM。

在线版需要 HTTPS 或本机回环地址才能申请摄像头。使用 Three.js、MediaPipe Tasks Vision 及 [Hand Landmarker 模型](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task)。
