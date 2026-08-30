import dotenv from 'dotenv'
import next from 'next'
import nextBuild from 'next/dist/build'
import path from 'path'
import fs from 'fs'
import net from 'net'

dotenv.config({
  path: path.resolve(__dirname, '../.env'),
})

import express from 'express'
import payload from 'payload'

import { seed } from './payload/seed'

const app = express()
const PORT = process.env.PORT || 3000

const isPortOpen = (port: number, host: string): Promise<boolean> => {
  return new Promise(resolve => {
    const socket = new net.Socket()
    socket.setTimeout(1500)
    socket.on('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.on('timeout', () => {
      socket.destroy()
      resolve(false)
    })
    socket.on('error', () => {
      socket.destroy()
      resolve(false)
    })
    socket.connect(port, host)
  })
}

const ensureMongo = async (): Promise<void> => {
  const uri = process.env.DATABASE_URI || 'mongodb://127.0.0.1:27017/payload-template-ecommerce'
  if (uri.includes('127.0.0.1') || uri.includes('localhost')) {
    const portMatch = uri.match(/:(\d+)/)
    const port = portMatch ? parseInt(portMatch[1], 10) : 27017
    const isOpen = await isPortOpen(port, '127.0.0.1')
    if (!isOpen) {
      console.log(`Starting embedded MongoDB on port ${port}...`)
      try {
        const { MongoMemoryServer } = require('mongodb-memory-server')
        const dbPath = path.resolve(__dirname, '../.mongo-data')
        if (!fs.existsSync(dbPath)) fs.mkdirSync(dbPath, { recursive: true })
        await MongoMemoryServer.create({
          instance: {
            dbPath,
            port,
            dbName: 'payload-template-ecommerce',
            storageEngine: 'wiredTiger',
          },
        })
        console.log(`Embedded MongoDB started successfully on port ${port}.`)
      } catch (err) {
        console.error('Failed to start embedded MongoDB:', err)
      }
    }
  }
}

const start = async (): Promise<void> => {
  await ensureMongo()

  await payload.init({
    secret: process.env.PAYLOAD_SECRET || '712kjbkuh87234sflj98713b_dev_secret_key_12345',
    express: app,
    onInit: () => {
      payload.logger.info(`Payload Admin URL: ${payload.getAdminURL()}`)
    },
  })

  if (process.env.PAYLOAD_SEED === 'true') {
    await seed(payload)
    process.exit()
  }

  if (process.env.NEXT_BUILD) {
    app.listen(PORT, async () => {
      payload.logger.info(`Next.js is now building...`)
      // @ts-expect-error
      await nextBuild(path.join(__dirname, '../'))
      process.exit()
    })

    return
  }

  const nextApp = next({
    dev: process.env.NODE_ENV !== 'production',
  })

  const nextHandler = nextApp.getRequestHandler()

  app.use((req, res) => nextHandler(req, res))

  nextApp.prepare().then(() => {
    payload.logger.info('Starting Next.js...')

    app.listen(PORT, async () => {
      payload.logger.info(`Next.js App URL: ${process.env.PAYLOAD_PUBLIC_SERVER_URL}`)
    })
  })
}

start()
