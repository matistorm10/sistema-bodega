import { createHash } from 'crypto'

// Clave interna de la sincronización nocturna. Se deriva de variables que ya existen solo en el servidor,
// así no hay que crear ni compartir ningún secreto nuevo. Solo usar en código de servidor (app/api).
export const claveCron = () => createHash('sha256').update(`${process.env.SUPABASE_SERVICE_ROLE_KEY || ''}:cron-finanzas`).digest('hex')
