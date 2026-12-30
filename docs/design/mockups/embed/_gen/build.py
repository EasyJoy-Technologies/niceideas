"""Builds the embed mockup pages from a real staging post. Usage: build.py <out dir> (staging on 127.0.0.1:3110)."""
import re, sys, urllib.request, pathlib
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
B = "http://127.0.0.1:3110"; SLUG = "czaqaadzpedktz"
get = lambda p: urllib.request.build_opener(urllib.request.ProxyHandler({})).open(B + p).read().decode()
def fetch(p):
    try: return get(p)
    except urllib.error.HTTPError as e: return e.read().decode()
OUT = '<svg class="ni-i" viewBox="0 0 24 24"><path d="M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4"/></svg>'
page = fetch(f"/p/{SLUG}?hl=zh-Hans"); gone = fetch("/p/zzzzzzzzzzzzzz?hl=zh-Hans")
svg = lambda label: re.search(rf'aria-label="{label}"[^>]*>(<svg.*?</svg>)', page, re.S).group(1)
heart, more, comment = svg("赞"), svg("举报"), svg("评论")
person = '<svg class="ni-i" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/></svg>'
def cmt(name, tag, when, text, likes, web):
    act = lambda inner: f'<button type="button" class="ni-act">{inner}</button>'
    return (f'<div class="ni-cmt"><span class="ni-cmt-ava">{person}</span><div class="ni-cmt-main"><div class="ni-cmt-top"><span class="ni-name">{name}</span>'
            f'<span class="ni-tag">{tag}</span><span class="ni-meta">{when}</span></div><p>{text}</p><div class="ni-cmt-actions">{act(heart + f"<span>{likes}</span>")}{act(comment + "回复")}</div></div></div>')
def build(name, theme, web=True, body=None, note=""):
    s = page if body is None else body
    head = re.sub(r"<script.*?</script>", "", s[:s.find("</head>")], flags=re.S)
    head = head.replace('href="/', f'href="{B}/')
    head = re.sub(r'<link rel="stylesheet" href="[^"]*(dark|shell|aside)\.css[^"]*"[^>]*>', "", head)
    if theme == "dark": head += f'<link rel="stylesheet" href="{B}/styles/dark.css">'
    head += '<link rel="stylesheet" href="embed.css">'
    m = s[s.find("<main"):s.find("</main>") + 7]
    m = re.sub(r'<a class="ni-back".*?</a>', "", m, flags=re.S)
    m = re.sub(r'<form class="ni-follow.*?</form>', "", m, flags=re.S)
    m = re.sub(r'<button type="button" class="ni-act ni-share".*?</button>', "", m, flags=re.S)
    m = re.sub(r'(<span class="ni-sp"></span>)?<button type="button" class="ni-act" data-report="".*?</button>', "", m, flags=re.S)
    m = re.sub(r'<dialog.*?</dialog>', "", m, flags=re.S)
    if web: m = re.sub(r'<form class="ni-composer".*?</form>', f'<a class="ni-cmt-open" href="#"><span>写下你的想法…</span>{OUT}</a>', m, flags=re.S)
    m = re.sub(r'<p class="ni-note">还没有评论.*?</p>', cmt("山里的风", "访客", "2 小时前", "这份清单我也想照着走一遍。", 3, web) + cmt("阿禾", "访客", "昨天", "栈桥那段清晨最好，记得带一件外套。", 1, web), m, flags=re.S)
    m = m.replace("评论 <span>0</span>", "评论 <span>2</span>").replace(">Demo 演示账号<", ">林晓<").replace('aria-hidden="true">D<', 'aria-hidden="true">林<')
    m = re.sub(r"@ubezrdut75", "@linxiao", m)
    m = m.replace('src="/', f'src="{B}/').replace('loading="lazy"', "")
    m = re.sub(r'(aria-label="评论"><svg.*?</svg><span>)0', r"\g<1>2", m, flags=re.S)
    m = re.sub(r'(aria-label="赞"[^>]*><svg.*?</svg><span>)0', r"\g<1>12", m, flags=re.S)
    if name.startswith("private"):  # as on the site: the author's like and comments only
        m = re.sub(r'<a class="ni-act"[^>]*aria-label="(转发|收藏)".*?</a>', "", m, flags=re.S)
    if not web:  # signed-in author: the comment is the account's
        m = re.sub(r'<input name="name"[^>]*>', "", m).replace("你将以匿名访客身份发表。", "以 林晓 的身份发表")
    if note: m = m.replace('<article', note + '<article', 1)
    (out / f"{name}.html").write_text(head + f'</head><body class="ni-embed">{m}</body></html>')
for t in ("light", "dark"): build(f"web-{t}", t)
build("app-light", "light", web=False)
lock = '<svg class="ni-i" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'
build("private-light", "light", note=f'<p class="ni-private-note">{lock}<span>这条帖子仅自己可见，设为公开后别人才能查看。</span></p>')
build("gone-light", "light", body=gone); build("gone-dark", "dark", body=gone)
prep = page[:page.find('<h1 class="ni-title"')]
build("preparing-light", "light", body=prep + '<div class="ni-body"><p class="ni-empty-body"><b>内容准备中</b><br>内容马上就会显示在这里。</p></div></article></main>')
(out / "embed.css").write_text((pathlib.Path(__file__).parent / "embed.css").read_text())
