export type NutritionEstimate = {
  food: string
  serving: string
  calories: number
  protein: number
  carbs: number
  fat: number
}

type FoodDefinition = Omit<NutritionEstimate, 'serving'> & {
  serving: string
  aliases: string[]
}

// Approximate values for the named standard portions. Indian recipes vary by
// size, batter, oil and ingredients, so the form always labels these estimates.
const foods: FoodDefinition[] = [
  // USDA FoodData Central FNDDS: Idli (FDC 2708346), 38 g portion.
  { food: 'Idli', aliases: ['idli', 'idly', 'steamed rice cake'], serving: '1 idli (38 g)', calories: 49, protein: 2.4, carbs: 9.5, fat: 0.1 },
  // USDA FoodData Central FNDDS: plain dosa (FDC 2708347), 80 g portion.
  { food: 'Dosa', aliases: ['dosa', 'dosai', 'plain dosa'], serving: '1 medium plain dosa (80 g)', calories: 168, protein: 4.6, carbs: 29.6, fat: 3.2 },
  // USDA FoodData Central FNDDS: dosa with filling (FDC 2709129), 267 g portion.
  { food: 'Masala dosa', aliases: ['masala dosa', 'masala dosai', 'potato dosa'], serving: '1 filled dosa (267 g)', calories: 491, protein: 14.6, carbs: 82.2, fat: 11.4 },
  { food: 'Pongal', aliases: ['pongal', 'ven pongal', 'khara pongal'], serving: '1 cup (about 200 g)', calories: 240, protein: 7, carbs: 38, fat: 8 },
  { food: 'Poori', aliases: ['poori', 'puri'], serving: '1 medium poori', calories: 101, protein: 2, carbs: 15, fat: 4 },
  { food: 'Chapati', aliases: ['chapati', 'chapathi', 'roti', 'phulka'], serving: '1 medium chapati (about 40 g)', calories: 104, protein: 3.1, carbs: 18, fat: 2.5 },
  { food: 'Cooked white rice', aliases: ['rice', 'white rice', 'cooked rice'], serving: '1 cup cooked (about 158 g)', calories: 205, protein: 4.3, carbs: 44.5, fat: 0.4 },
  { food: 'Sambar', aliases: ['sambar', 'sambhar'], serving: '1 cup (about 240 ml)', calories: 120, protein: 6, carbs: 18, fat: 3 },
  { food: 'Curd rice', aliases: ['curd rice', 'yogurt rice', 'thayir sadam', 'mosaranna'], serving: '1 cup (about 200 g)', calories: 220, protein: 7, carbs: 38, fat: 4 },
  { food: 'Chicken biryani', aliases: ['chicken biryani', 'chicken biriyani'], serving: '1 cup (about 200 g)', calories: 300, protein: 16, carbs: 38, fat: 9 },
  { food: 'Boiled egg', aliases: ['boiled egg', 'hard boiled egg', 'hard-boiled egg', 'egg'], serving: '1 large egg', calories: 78, protein: 6.3, carbs: 0.6, fat: 5.3 },
  { food: 'Banana', aliases: ['banana', 'small banana', 'medium banana'], serving: '1 medium banana (about 118 g)', calories: 105, protein: 1.3, carbs: 27, fat: 0.4 },
  { food: 'Apple', aliases: ['apple'], serving: '1 medium apple (about 182 g)', calories: 95, protein: 0.5, carbs: 25, fat: 0.3 },
  { food: 'Oats', aliases: ['oats', 'rolled oats', 'oatmeal'], serving: '40 g dry oats, cooked with water', calories: 152, protein: 5.3, carbs: 27, fat: 2.7 },
]

function normalize(value: string) {
  return value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim()
}

export function parseFoodQuantity(input: string): { foodName: string; quantity: number } {
  const value = input.trim()
  const match = value.match(/^(\d+(?:\.\d+)?)\s*(?:x\s*)?(.+)$/i)
  if (!match) return { foodName: value, quantity: 1 }
  const quantity = Number(match[1])
  return Number.isFinite(quantity) && quantity > 0 && quantity <= 50
    ? { foodName: match[2].trim(), quantity }
    : { foodName: value, quantity: 1 }
}

export function estimateNutrition(input: string, quantityOverride?: number): NutritionEstimate | null {
  const parsed = parseFoodQuantity(input)
  const quantity = quantityOverride ?? parsed.quantity
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 50) return null
  const query = normalize(parsed.foodName)
  const definition = [...foods]
    .sort((a, b) => Math.max(...b.aliases.map(x => normalize(x).length)) - Math.max(...a.aliases.map(x => normalize(x).length)))
    .find(item => item.aliases.some(alias => normalize(alias) === query))
  if (!definition) return null
  const round = (n: number) => Math.round(n * 10) / 10
  const serving = quantity === 1 ? definition.serving : `${quantity} × ${definition.serving}`
  return {
    food: definition.food,
    serving,
    calories: Math.round(definition.calories * quantity),
    protein: round(definition.protein * quantity),
    carbs: round(definition.carbs * quantity),
    fat: round(definition.fat * quantity),
  }
}
