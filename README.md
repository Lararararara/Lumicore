# Lumicore · 灵枢光量子计算实验平台

面向两比特变分量子算法（VQE）的交互演示：8×8 Clements MZI mesh、两光子、8 光学模式。理想模拟在浏览器本地执行；硬件实验由实验团队离线执行。

## GitHub Pages
此仓库仅保存静态前端，不保存客户哈密顿量、计算任务、原始实验数据、查询凭证、管理员密钥或数据库。

1. 在仓库 **Settings → Pages → Build and deployment** 中选择 **Deploy from a branch**。
2. 选择 `main` 分支和 `/(root)` 目录，保存。当前仓库为私有；是否支持 private repository 的 Pages 发布取决于 GitHub 账号计划/设置，请勿未经授权修改仓库可见性。
3. 页面发布成功后以 GitHub 显示的地址为准（项目站点预计为 `https://lararararara.github.io/Lumicore/`）。
4. 私密任务服务在公司服务器部署并配置 HTTPS 后，编辑 `config.js` 的 `apiBase` 为实际 HTTPS origin（不要加入 /api 或密钥）。

本版本在未配置后端时仍可运行理想模拟、生成/下载任务 JSON，并本地导入实际硬件结果 JSON；不会伪称向服务器提交。

## 私密数据
- 公开页面与私密数据服务分离。
- 客户提交任务后保存任务编号和独立随机查询凭证。
- 实验团队在公司内网管理页面查看任务、更新状态并上传结果 JSON。
- 不要将任务或结果上传到 GitHub Issues、仓库、Pages 静态文件或提交历史。
- 禁止将管理员凭证、查询凭证或数据库提交到 Git。
- 实际访问速度和国内网络连通性需部署后验证。

GitHub Pages 官方指南：https://docs.github.com/en/pages/quickstart
