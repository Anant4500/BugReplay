# Deployment

Everything runs on one Linux server with Docker. The server needs about 1 GB of free memory, 20 GB of disk and an
AMD/Intel or ARM processor.

```mermaid
flowchart LR
  V[Visitors] -->|HTTPS| C[Caddy: certificates, pages, limits on addresses]
  C --> A[API]
  C --> S[(Storage)]
  A --> P[(PostgreSQL)]
  A --> R[(Redis)]
  A --> S
  R --> W[Worker]
  W --> P
  W --> S
  P --> B[Daily backup]
```

Only Caddy can be reached from the internet, on ports 80 and 443.

## Try it on your own computer

```sh
npm run live:local
npm run live:check
npm run live:local:down
```

This starts the same containers as on a server, at http://bugreplay.localhost:8080, without HTTPS. The check plays a
stranger: it uses the demo shop and watches the replay.

## Put it online

> The containers, updates of the database, backup and restore were tried on a PC. The steps on a real server, HTTPS and the
> release on GitHub were not tried yet.

### 1. Server

Any provider works. The images exist for both kinds of processor.

| Provider           | Good to know                                                             |
| ------------------ | ------------------------------------------------------------------------ |
| Oracle Always Free | ARM server without costs. Oracle may stop servers that do nothing        |
| AWS EC2            | Credits for new accounts, and then normal prices. Use an elastic address |
| A small rented one | A few euros a month, and the least work                                  |

Choose Ubuntu. Allow incoming ports 22, 80 and 443 (TCP) and 443 (UDP), and log in with an SSH key and not with a
password. Then install Docker as described in its [documentation](https://docs.docker.com/engine/install/ubuntu/).

Oracle's Ubuntu also has a firewall inside the server. It must allow the ports too:

```sh
sudo iptables -I INPUT 5 -p tcp -m multiport --dports 80,443 -j ACCEPT
sudo iptables -I INPUT 5 -p udp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

### 2. Names

Three names must point to the server's address (DNS record type `A`):

| Name                          | Shows                   |
| ----------------------------- | ----------------------- |
| `bugreplay.example.com`       | Dashboard and API       |
| `shop.bugreplay.example.com`  | Demo shop               |
| `files.bugreplay.example.com` | Downloads of recordings |

Do this first. Without the names, Caddy cannot get certificates.

A free name from [DuckDNS](https://www.duckdns.org) works too. One name such as `bugreplay.duckdns.org` is enough,
because everything in front of it, such as `shop.`, leads to the same server.

### 3. Release

On GitHub, open **Actions > Release > Run workflow**. It refuses a version whose tests did not pass, builds the images
and publishes them on GitHub.

After the very first release, open both packages (`bugreplay-app` and `bugreplay-web`) on your GitHub profile and set
their visibility to public. Then the server can download them without a password. They contain no secrets.

### 4. Start

On the server:

```sh
git clone https://github.com/Anant4500/BugReplay.git
cd BugReplay/deploy
sh setup.sh bugreplay.example.com
docker compose up -d --wait
```

`setup.sh` writes `.env` with new random secrets. Keep a copy of this file in a password manager.

**If several projects share the server**, only one program can have the ports 80 and 443. It is called the door here. It has the
certificates and sends each address to its project. BugReplay expects it in the Docker network `door` with the address
`10.78.0.2`. Then the start is:

```sh
sh setup.sh --door bugreplay.example.com
docker compose up -d --wait
```

The door must send the three names to `bugreplay-web:80`. All parts of BugReplay together can take at most 3.3 GB of memory.

Create your account. This prints a link, and the link lets you choose a password:

```sh
docker compose exec api node apps/api/scripts/invite.ts you@example.com
```

Then connect the demo shop with your account:

```sh
docker compose exec api node apps/api/scripts/setup-demo.ts you@example.com
```

Then check it from your own computer:

```sh
SITE_URL=https://bugreplay.example.com npm run live:check
```

### 5. Updates

Run `crontab -e` on the server and add this line. It looks for a new release every five minutes:

```
*/5 * * * * sh $HOME/BugReplay/deploy/update.sh >> $HOME/update.log 2>&1
```

So the server fetches updates itself, and GitHub has no key to the server. If a file in `deploy/` changed, also run
`git pull` there.

To go back, set `VERSION=` in `.env` to the commit of an older release and run `sh update.sh`. This does not undo a
change in the database.

## Accounts

Nobody can register by themselves. To give someone an account, run the command with `invite.ts` again with their email, and send
them the link. It works once, for 48 hours. Afterwards, add them to a project in the dashboard.

The same command helps someone who forgot their password. With a mail server, they can also use "Forgot your password?" on the
login page.

To let everyone register, set `REGISTRATION: open` at both places in `compose.yml`.

## Settings

All are in `deploy/.env`. After a change, run `docker compose up -d`.

| Setting                 | Meaning                                                                                      |
| ----------------------- | -------------------------------------------------------------------------------------------- |
| `SMTP_URL`, `MAIL_FROM` | The mail server for alerts and for links to a new password. Without them, no emails are sent |
| `VERSION`               | A certain release. Without it, always the newest                                             |

## Backup

The server saves the database once a day in `deploy/backups` and keeps seven days. Recordings are not saved, because they
are deleted after 14 days anyway.

A copy on the same server does not help if the server is lost. Fetch one from time to time:

```sh
scp -r you@server:BugReplay/deploy/backups ./bugreplay-backups
```

To bring one back, on the server:

```sh
sh restore.sh backups/bugreplay-2026-12-30-030000.dump
```

This is tested: the sessions table was deleted, and everything was there again afterwards.

## Watch it

- `https://your-address/health` answers 200 only if the database, Redis and storage work. Give this address to a free
  uptime service, which then sends an email when it fails.
- `docker compose ps` shows the state of every part, and `docker compose logs --tail 100 api worker` the last messages.
- `df -h` shows the free disk space.

## With real AWS S3

The storage container can be replaced by S3. Set `S3_REGION`, `S3_BUCKET` and the two keys in `compose.yml`, and remove
`S3_ENDPOINT`, `S3_PUBLIC_ENDPOINT` and the services `storage` and `storage-setup`. On AWS, create the bucket by hand:

- Block all public access.
- CORS: allow `GET` from the address of the dashboard.
- Lifecycle rule: delete objects with the prefix `projects/` after 16 days.
- Give the key only `s3:GetObject`, `s3:PutObject`, `s3:DeleteObject` and `s3:ListBucket` for this one bucket.

Also add the address of the bucket to `connect-src` in the `Caddyfile`. This way was not tried yet.

## Stop all costs

Removing the containers is not enough, because the provider still bills the server. Fetch a backup, then delete the
server, its disk, its fixed address and its bucket on the provider's website. Set a budget alarm on the first day.
