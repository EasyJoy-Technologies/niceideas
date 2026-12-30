# 帖子页「嵌入」样式（给乐趣记事本「我的分享」宽屏用）

2026-12-30 · 状态：**Xianglin 2026-12-30 已确认，两步都做；第 1 步 v1.0.103 已上 staging 和生产（2026-12-30）；第 2 步 2a、2c v1.0.104 已上 staging 和生产（2026-12-30）；后台 2b（API 1.2.918）已上 staging 和国际区生产（2026-12-30），等 nicenote 接入** · 提出方：nicenote（`NiceNote/master/nicenote/docs/mockups/my-shares-wide-1230/`）

效果图：`docs/design/mockups/embed/`（`1-light.jpg` 浅色、`2-dark.jpg` 深色，各 420 / 760 / 1140；`3-states.jpg` App 内、仅自己可见、准备中、不可见）。用 staging 的真实帖子和现有样式画的，评论和数字是示例。

## 1. 结论

- 新增 `/p/{slug}/embed`，App 的 WebView 和网页版 iframe 用同一套样式。
- **分两步。第 1 步只改 NiceIdeas，不需要后台。**上线后：
  - macOS / Windows / 平板 App：五种可见范围都能接（WebView 里有登录会话，沿用契约 §10 的登录票）。
  - 网页版：公开、有链接的人可以接。
- 第 2 步（要后台加一个接口）：网页版 iframe 里也能看仅自己可见 / 仅朋友 / 仅关注者。
- 网页版 iframe 里**只看不操作**：赞、评论、转发、收藏都在新标签页里做（原因见 §4）。

## 2. 网址

| 用在哪 | 网址 | 允许嵌入 | 能不能操作 |
|---|---|---|---|
| App 的 WebView | `/p/{slug}/embed?theme=dark&hl=zh-Hans` | 不允许（`frame-ancestors 'none'`） | 和现在一样 |
| 网页版 iframe | `/p/{slug}/embed?frame=1&theme=dark&hl=zh-Hans` | 只允许乐趣记事本网页版 | 只看，操作去新标签页 |

- `theme`：`light` / `dark` / `auto`（默认，跟随系统）。`hl`：语言代码，现在就有。两者都直接按网址出页面，**不写 Cookie、不跳转**；不认识的值按默认处理。
- `slug` 从 `share.url` 里取，不要另存。别人拿到的分享链接仍是 `share.url`，嵌入地址不外发，也不被搜索引擎收录。
- 现有 `/p/{slug}` 的行为（包括 `?theme=` 写 Cookie 再跳转）不变。
- `/p/` 在中国大陆可以访问，嵌入地址也一样。

## 3. 样式

- 去掉：页头、页脚、侧栏、「← 发现」、手机标签栏、Cookie 弹窗、「分享」、帖子的「⋯」、自己帖子上多余的「关注」按钮。
- 正文和评论最宽 820px，居中；宽屏多出来的宽度左右均分（1140 宽时各 160px）。不到 900px 就铺满，只留内边距：窄 20px，宽（≥ 768px）40px。长文章和短内容用同一个页面。（Xianglin 2026-12-30：超宽屏左右留适当空白，别留多，窄了不留。）图片不放大超过原图，最高约一屏（现有规则）。
- 底色用帖子卡片的底色，浅 `#FFFFFF`、深 `#171A21`。App 里 `webTopDark` 现在是 `#0F1115`，嵌入时要换成 `#171A21` 才接得上。
- < 768px：赞 / 评论 / 转发 / 收藏固定在底部；≥ 768px：在正文下面一行。和现在一样。仅自己可见的帖子只有赞和评论，也和现在一样。
- 「准备中」、已删除、已下架、不可见、仅关注者 / 仅朋友的提示页，都有嵌入样式。
- 帖子的「⋯」里还有「编辑」。去掉后，要改内容就在记事里改，或者在浏览器里打开帖子。
- 复用现有页面组件，只加一个小样式文件和一个「嵌入」开关，不另写一套页面。预计不需要新文案。

## 4. 网页版 iframe 为什么只看不操作

1. **Cookie 用不了。**我们的登录和访客 Cookie 都是 `SameSite=Lax`，在别的网站的 iframe 里不会带上。现在不登录也能点赞，靠访客 Cookie 认人；没有它，每点一次都像一个新访客，赞数会虚高，状态也留不住。
2. **防诱导点击。**能嵌入的页面里没有任何会改数据的按钮，被人套壳也点不出事。所以把「允许嵌入」和「只看」绑在同一个 `frame=1` 上：不带它就嵌不进去，带了就没有操作。

具体行为：
- 赞、转发、收藏、评论框、回复：新标签页打开 `/auth/sign-in?next=/p/{slug}`，登录后回到这篇，以本人身份操作。大陆没有登录页，直接打开 `/p/{slug}`。
- 正文链接、作者主页、来源标记、「更多评论」：新标签页打开。评论数按钮只在本页滚动到评论。
- 图片放大、音频播放照常。
- App 的 WebView 里不加 `target=_blank`，行为和现在一样；点到作者主页会进完整网站，要不要拦下来改用浏览器打开，由 App 决定。

**第 2 步之前，非公开帖子的「在新标签页中打开」请用 `https://niceideas.app/auth/sign-in?next=/p/{slug}`**，不要直接用 `share.url`：浏览器没登录过 NiceIdeas 时，仅自己可见的帖子会显示「找不到这条内容」，页面上也没有登录入口。两边都用 `id.nicematrix.com` 登录，预计不用再输密码（按代码推断，没有实测）。这个地址现在就能用，大陆除外。

## 5. 响应头

| | 嵌入页（`frame=1`） | 嵌入页（App） |
|---|---|---|
| `Content-Security-Policy` | 同现有，去掉统计域名；`frame-ancestors` = 本环境的网页版地址 | 同左，但 `frame-ancestors 'none'` |
| `Referrer-Policy` | `same-origin` | `same-origin` |
| `X-Robots-Tag` | `noindex` | `noindex` |
| `Cache-Control` | `private, no-cache`；带查看票时 `no-store` | `private, no-cache` |

- 网页版地址按环境配置，**每个环境只放行自己那一个**：生产 `https://nicenoteapp.com`，staging `https://staging.nicenoteapp.com`。这和你提的「两个都放行」不同：staging 的分享在 `t.niceideas.app`，生产不需要信任 staging。
- 不发 `X-Frame-Options`（它不能指定某个网站）。2026-12-30 实测 `niceideas.app` 和 `t.niceideas.app` 只有 CSP 这一处拦截。
- 统计：嵌入页不输出 Cookie 弹窗，也不输出统计脚本和统计编号；CSP 里没有统计域名，加载也会被挡住。

建议的 iframe：

```html
<iframe name="ni-share" title="…" referrerpolicy="no-referrer"
  sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
  src="https://niceideas.app/p/{slug}/embed?frame=1&theme=dark&hl=zh-Hans"></iframe>
```

网页版现在没有设 CSP；以后要加的话，`frame-src` 和 `form-action` 都要放行 NiceIdeas。

**状态通知**：iframe 外面看不到页面是否正常，所以嵌入页加载后发一条 `postMessage`，只发给放行的地址：`{ source: "niceideas", type: "embed", slug, state }`，`state` 为 `ok` / `preparing` / `locked` / `not_found` / `gone`。接收时请核对 `event.origin`。

## 6. 第 2 步：查看票（网页版看非公开帖子）

**谁签发、谁校验**：后台确认「这条分享是这个用户的」；NiceIdeas 签发、保存、校验。和 §10 登录票的分工相同，但两种票分开存，互相不能通用：查看票换不到登录会话。

1. 网页版服务器 → 后台：`POST /v1/niceideas/shares/{note_id}/view-tickets`（用户的 access token，鉴权同契约 §2）。五种可见范围都签发，不只是非公开的三种：网页版手里的可见范围可能是旧的。
2. 后台核对分享归属 → NiceIdeas：`POST /posts/{id}/view-tickets` `{ userId }`（签名同契约 §3.1）。NiceIdeas 再核对 `userId` 就是作者，返回 201 `{ ticket, expiresAt, embedUrl }`。
3. 后台返回 200 `{ ok: true, data: { ticket, embed_url, expires_at } }`，`Cache-Control: no-store`。`embed_url` 已带 `frame=1`。
4. 网页版用隐藏表单 `POST` 到 iframe（`target="ni-share"`），`embed_url` 后面加 `&theme=…&hl=…`，表单里只有 `ticket`。提交前核对 `embed_url` 和 `share.url` 是同一个域名。
5. NiceIdeas 直接返回页面，不跳转、不写 Cookie、不读 Cookie。

| 要求 | 做法 |
|---|---|
| 只能看这一篇、只读 | 票绑定帖子和作者；带票打开的页面就是 §4 的只看样式 |
| 尽快过期 | 256 位随机值，60 秒内有效，只能用一次，只存哈希 |
| 不进日志和 Referer | 票在表单正文里，不在网址里；日志只记结果类别 |
| 别的网站拿去用 | 带票的页面也只能嵌在放行的地址里（`frame-ancestors`）；票本身不改任何数据。不检查 `Origin`：乐趣记事本网页版的 `Referrer-Policy` 是 `same-origin`，跨站表单提交时浏览器发的 `Origin` 是 `null` |

**NiceIdeas 返回给后台的错误**
- 帖子不存在 → 404 `post.not_found`。
- `userId` 不是作者 → **403 `post.not_author`**（新增）。不能和上一条共用 404：后台收到 404 会把分享记为已撤回。正常情况下不会出现。
- 已删除 → 409 `post.unpublished`；已下架 → 409 `post.removed`；账号注销中 → 409 `user.deleting`。

**后台返回给网页版的错误**（沿用契约 §2.7，不新增）

| 情况 | 返回 |
|---|---|
| 没有分享、已撤回、帖子不存在或已删除 | 404 `share.not_found`（后两种同时记为已撤回） |
| 已下架 | 409 `share.post_removed` |
| 注销流程中 | 403 `share.forbidden` |
| 帖子还没建好、NiceIdeas 超时或出错、`post.not_author` | 503 `share.unavailable` |
| 太频繁 | 429 `share.rate_limited` |

拿不到票时，网页版只给「在新标签页中打开」。

**票无效、过期、已用过或不是这一篇的**：公开和有链接的人照常显示（`ok`）；其余显示普通的「找不到」或锁定页，`state` 为 `ticket_invalid`，帖子不存在时也一样，猜不出帖子有没有。网页版收到后重新取一次票，再不行就只给「在新标签页中打开」。

**限流和超时**：每用户每分钟 60 次，单独计数。后台等 NiceIdeas 最多 1.5 秒，网页版整体等 3 秒。每次调用签发一张新票（不幂等）；后台断线重发时可能多出一张没人用的票，60 秒后失效。

**图片和音频**：非公开帖子的媒体走 `/p/{slug}/media/{key}`，现在靠登录 Cookie 认人。带票打开的页面里，每个地址带 `sig=<到期时间>.<签名>`：1 小时有效，只对这一个文件有效。每次读取仍检查帖子还在、文件还属于它；删除帖子后立刻失效。
- 这个地址会出现在网页和访问日志里，这是图片标签绕不开的。拿到它的人 1 小时内能看这一个文件，看不到帖子。
- staging 的 nginx 已经会把带 `sig=` 的网址抹掉参数再记日志；**生产的 nginx 没有这条规则，会记下完整网址**。建议第 2 步上线时补上同样的规则，需要单独确认一次 nginx 重载。
- 页面开着超过 1 小时，没加载过的图片和音频会打不开，重新打开即可。

**刷新**：票只能用一次。切换主题、语言或重新加载时，网页版要重新取票再提交。「准备中」页带票时不自动刷新，收到 `state: "preparing"` 后至少隔 5 秒再取新票重试，并设次数上限。

考虑过、没有采用的做法：
- 分区 Cookie（`SameSite=None; Partitioned`）：用户关掉第三方 Cookie 或浏览器较旧时不可靠，而且等于在 iframe 里登录，权限比「看一篇」大得多。
- 后台自己签票、NiceIdeas 只验签：少一次调用，但要多一把密钥，用过的票仍要记录。
- 票放在网址里：会进日志、历史记录和 Referer。
- 网页版服务器代取页面再显示：别人写的评论会跑在 `nicenoteapp.com` 自己的域名下，风险更大。

## 7. 步骤

| 步 | 谁 | 内容 | 做完能接什么 |
|---|---|---|---|
| 1 | NiceIdeas | `/embed` 页面、`frame=1`、响应头、主题和语言参数、各种状态页、状态通知；加一项环境配置，不改数据库 | **nicenote 可以开始接**：App 全部可见范围；网页版的公开、有链接的人 |
| 2a | NiceIdeas | 签发查看票、带票打开、媒体签名；新增一张表 | 后台可以联调 |
| 2b | 后台 | `POST /v1/niceideas/shares/{note_id}/view-tickets` | 网页版的其余三种 |
| 2c | NiceIdeas | 生产 nginx 日志规则（单独确认） | — |

第 2 步先改契约再写代码：Xianglin 确认后，由 nicematrix-system 在 `niceideas-share.md` 加 §11，并在 §3 的幂等规则里写明例外。后台不加新开关，所以每个环境都必须 **2a 先上、2b 后上**。

每一步都先上 staging，nicenote 接好、试过，再确认上生产。

App 接第 1 步：兑换登录票时 `next` 填 `/p/{slug}/embed?theme=…&hl=…` 即可，契约 §10 不用改；取票失败就按访客打开同一地址。

## 8. 测试

- 样式：420 / 760 / 1140，浅色深色，从右往左的语言，长标题、长图、表格、代码不溢出。
- 普通帖子页和其他页面仍是 `frame-ancestors 'none'`；`frame=1` 的页面里没有表单、没有会改数据的按钮；没有 `Set-Cookie`、没有统计脚本。
- 五种可见范围 ×（访客 / 作者会话 / 带票），加上准备中、已删除、已下架、注销中。
- 票：过期、用第二次、换一篇、换用户、拿去换登录会话，全部拒绝。媒体签名：过期、改文件名、帖子已删除，全部拒绝。
- 真实浏览器：Chrome、Safari、Firefox，第三方 Cookie 打开和关闭各一遍。App 真机由 nicenote 测。

## 9. 要确认的

**Xianglin**
1. ~~效果图可以吗？~~ **已定（Xianglin 2026-12-30）**：宽屏左右留适当空白，窄屏不留，见 §3。
2. ~~网页版里赞、评论等都去新标签页操作，可以吗？~~ **已定（Xianglin 2026-12-30）**：可以，新标签页打开的就是 NiceIdeas 本身。App 里不变。
3. ~~两步都做，还是先只做第 1 步？~~ **已定（Xianglin 2026-12-30）：两步都做**，第 1 步先上。

**nicenote**：网页版 README 里只有 `nicenoteapp.com` 和 `staging.nicenoteapp.com` 两个地址，方案按这两个写；如果还有别的，请告诉我。

**后台**：nicematrix-system 2026-12-30 核对过，接口可以这样加，网页版的令牌能直接用，意见已写进 §6 和 §7。图片签名和 nginx 日志规则不在它的核对范围内。后台动手和上生产都要等 Xianglin 确认。
