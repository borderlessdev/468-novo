/**
 * Apaga todos os documentos da coleção `visits`, exceto os das empresas
 * (organizations) com nome "teste". Não toca em nenhuma outra coleção.
 *
 * Uso:
 *   node scripts/delete-visits-except-org.mjs            # simulação (não apaga)
 *   node scripts/delete-visits-except-org.mjs --confirm  # apaga de verdade
 *
 * Nome da empresa preservada (override): KEEP_ORG_NAME="teste"
 * Credenciais Master (override via env): WIPE_EMAIL / WIPE_PASSWORD
 */
import { initializeApp } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { collection, getDocs, getFirestore, writeBatch } from 'firebase/firestore'

const firebaseConfig = {
  apiKey: process.env.VITE_FIREBASE_API_KEY || 'AIzaSyDfrFNQHOZfweb-V-O2sssoVQIwupVVgxc',
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN || 'programa-visitas-72be9.firebaseapp.com',
  projectId: process.env.VITE_FIREBASE_PROJECT_ID || 'programa-visitas-72be9',
  storageBucket:
    process.env.VITE_FIREBASE_STORAGE_BUCKET || 'programa-visitas-72be9.firebasestorage.app',
  messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '112848844249',
  appId: process.env.VITE_FIREBASE_APP_ID || '1:112848844249:web:1a8f5b0d8e6bec6bc315c8',
}

const EMAIL = process.env.WIPE_EMAIL || 'master@promover.experience'
const PASSWORD = process.env.WIPE_PASSWORD || 'Master@468!'
const KEEP_ORG_NAME = (process.env.KEEP_ORG_NAME || 'teste').trim().toLowerCase()
const CONFIRM = process.argv.includes('--confirm')
const BATCH_SIZE = 400

const app = initializeApp(firebaseConfig)
const auth = getAuth(app)
const db = getFirestore(app)

function normalize(value) {
  return String(value ?? '').trim().toLowerCase()
}

async function main() {
  console.log(`Projeto: ${firebaseConfig.projectId}`)
  console.log(`Login como ${EMAIL}…`)
  await signInWithEmailAndPassword(auth, EMAIL, PASSWORD)

  const orgsSnap = await getDocs(collection(db, 'organizations'))
  const orgNameById = new Map(orgsSnap.docs.map((d) => [d.id, String(d.data().name ?? '')]))
  const keepOrgs = orgsSnap.docs.filter((d) => normalize(d.data().name) === KEEP_ORG_NAME)

  if (keepOrgs.length === 0) {
    console.error(`\nNenhuma empresa com nome "${KEEP_ORG_NAME}" encontrada. Abortando sem apagar nada.`)
    console.error('Empresas existentes:')
    for (const [id, name] of orgNameById) console.error(`  - ${name || '(sem nome)'} [${id}]`)
    process.exit(1)
  }

  const keepOrgIds = new Set(keepOrgs.map((d) => d.id))
  console.log('\nEmpresas preservadas:')
  for (const org of keepOrgs) console.log(`  - ${org.data().name} [${org.id}]`)

  const visitsSnap = await getDocs(collection(db, 'visits'))
  const keep = []
  const remove = []
  for (const visit of visitsSnap.docs) {
    const orgId = visit.data().orgId
    if (orgId && keepOrgIds.has(orgId)) keep.push(visit)
    else remove.push(visit)
  }

  console.log(`\nVisitas no banco: ${visitsSnap.size}`)
  console.log(`  Mantidas: ${keep.length}`)
  console.log(`  A apagar: ${remove.length}`)

  const byOrg = new Map()
  for (const visit of remove) {
    const orgId = visit.data().orgId || '(sem empresa)'
    if (!byOrg.has(orgId)) byOrg.set(orgId, [])
    byOrg.get(orgId).push(visit)
  }
  if (byOrg.size > 0) {
    console.log('\nA apagar, por empresa:')
    for (const [orgId, visits] of byOrg) {
      const name = orgNameById.get(orgId) || (orgId === '(sem empresa)' ? orgId : '(empresa inexistente)')
      const sample = visits
        .slice(0, 3)
        .map((v) => `"${v.data().title ?? v.id}"${v.data().isDeleted === true ? ' (lixeira)' : ''}`)
        .join(', ')
      console.log(`  - ${name} [${orgId}]: ${visits.length} — ex.: ${sample}`)
    }
  }

  if (!CONFIRM) {
    console.log('\nSimulação: nada foi apagado. Rode com --confirm para apagar.')
    process.exit(0)
  }

  let deleted = 0
  for (let i = 0; i < remove.length; i += BATCH_SIZE) {
    const batch = writeBatch(db)
    for (const visit of remove.slice(i, i + BATCH_SIZE)) batch.delete(visit.ref)
    await batch.commit()
    deleted += Math.min(BATCH_SIZE, remove.length - i)
    console.log(`  apagadas ${deleted}/${remove.length}`)
  }
  console.log(`\nConcluído: ${deleted} visita(s) apagada(s), ${keep.length} mantida(s).`)
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
