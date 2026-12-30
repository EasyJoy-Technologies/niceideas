"""Long article at 1140: A fills the width, B caps the column at 760. Usage: longread.py <out dir of build.py>"""
import re, sys, pathlib
out = pathlib.Path(sys.argv[1]); src = (out / "web-light.html").read_text()
P = ["早上七点出发，路上的雾还没散。到湖边时太阳刚好从山后面出来，水面一下子亮了。木栈道上只有两个钓鱼的人，水面平得像一张纸，远处的云杉倒映在水里，风一来就碎成一片一片的光。",
"这次没有赶行程，只给自己列了几件想做的小事：把手机放进背包最里面，沿着湖边慢慢走一圈；找一块晒得到太阳的石头坐下来，把带来的那壶热茶喝完；在本子上画一张歪歪扭扭的地图，记下哪一段路有松果，哪一段路能听见水声。",
"中午在岸边的木屋吃了一碗热汤面。老板说前几天下过一场雨，山上的路还有点滑，让我们不要走得太远。我们就在附近转了转，看见几只松鼠在树根旁边埋东西，一点也不怕人。",
"下午风大了一些，湖面起了细细的浪。我把外套裹紧，坐在栈桥尽头听了很久的水声。回去的路上想，原来慢下来并不需要去很远的地方，只要有一整天不看时间就够了。"]
body = '<div class="ni-body"><div class="ni-text">' + "".join(f"<p>{p}</p>" for p in P) + "</div>"
page, n = re.subn(r'<div class="ni-body"><div class="ni-text">.*?</div>.*?(?=<div class="ni-body-end"|<a class="ni-source|<div class="ni-source|<p class="ni-source|</article>)', lambda m: body + "</div>", src, count=1, flags=re.S)
assert n == 1
(out / "long-a.html").write_text(page)
cap = "<style>.ni-embed .ni-post,.ni-embed .ni-comments{padding-inline:max(2.5rem,calc((100% - 47.5rem)/2))}</style>"
(out / "long-b.html").write_text(page.replace("</head>", cap + "</head>", 1))
