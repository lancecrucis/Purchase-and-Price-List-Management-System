import 'dotenv/config'
import { app } from './app.js'

if (process.env.VERCEL !== '1') {
  const port = Number(process.env.PORT ?? 3001)
  app.listen(port, () => console.log(`API listening on port ${port}`))
}
