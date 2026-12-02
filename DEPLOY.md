# Разгортванне ЛідаГіда

## Сервер

- Крыніца: `/home/server/projects/lidagid`
- Статычны корань: `/var/www/lidagid`
- nginx: `/etc/nginx/sites-available/lidagid`, слухае `127.0.0.1:8097`
- Cloudflare Tunnel: `lidagid.parkavajaserver.xyz` → `http://127.0.0.1:8097`
- Публічны адрас: https://lidagid.parkavajaserver.xyz/
- Часовы дубль праз ужо працуючы дамен: https://lidalens.parkavajaserver.xyz/lidagid/

## Абнаўленне статыкі

```bash
cd /home/server/projects/lidagid
# змены праз git pull / scp / рэдагаванне
sudo rsync -a --delete \
  --exclude=.git --exclude=tools --exclude=README.md --exclude=DEPLOY.md \
  /home/server/projects/lidagid/ /var/www/lidagid/
sudo chmod -R a+rX /var/www/lidagid
```

`chmod` абавязковы: калі тэчка створана праз `scp`, яна можа атрымаць
правы `700`, і nginx не зможа прачытаць CSS/JS. Прыкмета — 404 менавіта
на `css/` і `js/`, пры гэтым `index.html` і `data/` аддаюцца.

Пасля змены `css/`, `js/`, `sw.js` абавязкова паднімі `VERSION` у `sw.js`
і `?v=` у `index.html`/`welcome.html`, інакш браўзеры пакажуць старую версію
з service worker.

## Праверка

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8097/
curl -s http://127.0.0.1:8097/ | grep -o '<title>[^<]*</title>'
```

## Лакальны рэдактар

Візуальны рэжым праўкі запускаецца асобна і не ўваходзіць у дэплой:

```bash
python tools/editor_server.py
```

Адкрывайце `http://localhost:8099/?edit=1`. Чарнавікі пішуцца ў `tools/.tmp/` (гэтая папка ігнаруецца git). Не адкрывайце порт у інтэрнэт.

## DNS

Публічны DNS ужо бачыць домен. Калі лакальны роўтар доўга трымае стары
NXDOMAIN, дапаможа змена DNS на 1.1.1.1 або чаканне заканчэння TTL.
