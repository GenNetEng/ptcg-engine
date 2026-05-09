import Fastify from 'fastify'

const app = Fastify({ logger: true })

app.get('/health', async () => ({
  status: 'ok',
  engine: 'ptcg-engine',
  version: '0.1.0',
}))

const port = Number(process.env.PORT ?? 3000)
await app.listen({ port, host: '0.0.0.0' })
