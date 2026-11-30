# 微波技术 · 交互实验平台

一个纯静态的教学工具站点：左侧边栏切换不同交互案例，右侧用 iframe 展示，风格统一、互不干扰。

线上地址：https://microwave-10i3142f.maozi.io/

## 目录结构

```
index.html              外壳页面（侧边栏、顶部栏、iframe 容器、hash 路由）
apps/smith-chart.html   案例：史密斯圆图 · LC 阻抗匹配设计
apps/waveguide.html     案例：矩形波导 · 立体透视与波矢空间矢量图
apps/traveling-wave.html 案例：行波与驻波 · 传输线电压可视化
apps/transmission-line/ 案例：传输线计算器（index.html + styles.css + app.js）
apps/waveguide-field/   案例：导波结构场分布（矩形波导 / 同轴线 / 微带线，index.html + styles.css + app.js）
```

## 新增一个交互案例

1. 把新的 HTML 文件放进 `apps/` 目录，例如 `apps/filter.html`
   - 建议做成**自包含单文件**（CSS、JS 全部内联，不依赖外部 CDN），加载最快、最稳定
2. 打开 `index.html`，在 `<script>` 里的 `APPS` 数组末尾加一项：

```js
{
  id: 'filter',                 // 唯一标识，会出现在地址栏 #/filter
  name: '微带滤波器',            // 侧边栏显示的名称
  tag: '选型',                  // 小标签，可留空字符串
  desc: '低通/带通滤波器参数设计与响应曲线',
  file: 'apps/filter.html',
  icon: 'grid'                  // 可选：'chart' | 'wave' | 'grid' | 'pulse' | 'line' | 'field'
}
```

3. 提交并推送到 `main`，帽子云会自动重新部署，线上地址不变

## 其他说明

- 地址栏支持 `#/案例id` 直达，例如 `/#/waveguide`；会记住上次打开的案例
- 手机端（宽度 ≤ 860px）侧边栏自动收成抽屉，点左上角按钮展开
- 每个案例的「在新窗口打开」可单独全屏使用
- 部署：帽子云静态网站，来源 GitHub `shidoublejing/microwave`，分支 `main`，构建命令与输出目录留空
