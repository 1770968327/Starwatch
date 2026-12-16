import { DatabaseSync } from 'node:sqlite'
import path from 'node:path'
const location = process.argv.includes('--release')
  ? path.join(process.env.APPDATA, 'TideAiNews/news.sqlite')
  : process.argv.includes('--archive')
    ? '.cache/archive-run/.cache/qa-profile/news.sqlite'
    : '.cache/qa-profile/news.sqlite'
const db = new DatabaseSync(location, { readOnly: true })
for (const row of db
  .prepare("select k,v from settings where k in ('lastSync','lastAttempt','pruned','since','sources','seed')")
  .all()) {
  const val = JSON.parse(row.v)
  console.log(
    row.k,
    row.k === 'sources'
      ? val.map((s) => s.id + ':' + (s.error || (s.lastSuccess ? s.count : 'n/a'))).join(', ')
      : typeof val === 'number'
        ? new Date(val).toISOString()
        : val
  )
}
console.log(
  db
    .prepare(
      "SELECT count(*) as total, sum(length(coalesce(json_extract(payload, '$.summary'),''))>0) as withbody, sum(readAt>0) as read, sum(savedAt>0) as saved FROM items"
    )
    .get()
)
console.log(db.prepare('SELECT count(*) as pics,sum(bytes is not null) as loaded FROM images').get())
db.close()
