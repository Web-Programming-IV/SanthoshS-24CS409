import 'dotenv/config'
import express from 'express'
import mongoose from 'mongoose'

const app = express()
app.use(express.json())
const workoutSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  goal: { type: String, required: true, trim: true },
  difficulty: { type: String, enum: ['Beginner', 'Intermediate', 'Advanced'], default: 'Beginner' },
  scheduledDate: { type: Date, required: true },
  duration: { type: Number, required: true, min: 1, max: 1440 },
}, { timestamps: true })
const Workout = mongoose.model('LabWorkout', workoutSchema)
const router = express.Router()

router.get('/', async (_req, res, next) => {
  try { res.json(await Workout.find().sort({ scheduledDate: 1 })) } catch (e) { next(e) }
})
router.get('/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid workout id' })
    const workout = await Workout.findById(req.params.id)
    return workout ? res.json(workout) : res.status(404).json({ error: 'Workout not found' })
  } catch (e) { return next(e) }
})
router.post('/', async (req, res, next) => {
  try { const workout = await Workout.create(req.body); res.status(201).json(workout) } catch (e) { next(e) }
})
router.put('/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid workout id' })
    const workout = await Workout.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true })
    return workout ? res.json(workout) : res.status(404).json({ error: 'Workout not found' })
  } catch (e) { return next(e) }
})
router.delete('/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid workout id' })
    const workout = await Workout.findByIdAndDelete(req.params.id)
    return workout ? res.status(204).end() : res.status(404).json({ error: 'Workout not found' })
  } catch (e) { return next(e) }
})
app.use('/api/workouts', router)
app.use((err, _req, res, _next) => res.status(err.name === 'ValidationError' ? 400 : 500).json({ error: err.message }))

await mongoose.connect(process.env.MONGODB_URI)
const port = Number(process.env.PORT || 5000)
app.listen(port, () => console.log(`Workout API running at http://localhost:${port}/api/workouts`))
