import 'dotenv/config'
import express from 'express'
import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 24) throw new Error('Set JWT_SECRET to at least 24 characters')
const app = express()
app.use(express.json())
const User = mongoose.model('LabUser', new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
}, { timestamps: true }))
const tokenFor = (user) => jwt.sign({ sub: user.id, email: user.email }, process.env.JWT_SECRET, { expiresIn: '1h' })

app.post('/api/auth/register', async (req, res, next) => {
  try {
    const { name, email, password } = req.body
    if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email) || typeof password !== 'string' || password.length < 8)
      return res.status(400).json({ error: 'Name, valid email, and password (8+ characters) are required' })
    if (await User.exists({ email: email.toLowerCase().trim() })) return res.status(409).json({ error: 'Email already registered' })
    const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12) })
    return res.status(201).json({ token: tokenFor(user), user: { id: user.id, name: user.name, email: user.email } })
  } catch (e) { return next(e) }
})
app.post('/api/auth/login', async (req, res, next) => {
  try {
    const user = await User.findOne({ email: String(req.body.email || '').toLowerCase().trim() })
    if (!user || !await bcrypt.compare(String(req.body.password || ''), user.passwordHash)) return res.status(401).json({ error: 'Invalid email or password' })
    return res.json({ token: tokenFor(user), user: { id: user.id, name: user.name, email: user.email } })
  } catch (e) { return next(e) }
})
app.get('/api/profile', (req, res) => {
  const header = req.get('authorization') || ''
  if (!header.startsWith('Bearer ')) return res.status(401).json({ error: 'Bearer token required' })
  try { return res.json({ user: jwt.verify(header.slice(7), process.env.JWT_SECRET) }) }
  catch { return res.status(401).json({ error: 'Token is invalid or expired' }) }
})
app.use((err, _req, res, _next) => res.status(err.code === 11000 ? 409 : 500).json({ error: err.code === 11000 ? 'Email already registered' : 'Server error' }))
await mongoose.connect(process.env.MONGODB_URI)
app.listen(Number(process.env.PORT || 5001), () => console.log('JWT auth lab listening on port', process.env.PORT || 5001))
