import 'dotenv/config'
import { app } from './app.js'

const port = Number(process.env.PORT ?? 3001)

app.disable('x-powered-by')
app.listen(port, () => console.log(`API listening on port ${port}`))
