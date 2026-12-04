import { expect, test } from '@playwright/test'
import { abrir, baixar } from './ajuda'

const SENHA = 'canivete-suico-42'

const escolher = (page: import('@playwright/test').Page, nome: string, bytes: Buffer) =>
  page.locator('input[type=file]').setInputFiles({
    name: nome,
    mimeType: 'application/octet-stream',
    buffer: bytes
  })

// o Argon2id vem de uma biblioteca em WebAssembly, e o CSP do site bloqueava
// compilar WebAssembly. isso so aparecia em producao, porque o servidor local
// nao servia o CSP. agora serve, entao este teste passa por ele
test('o navegador consegue compilar WebAssembly com o CSP do site', async ({ page }) => {
  await abrir(page, '/encrypt')

  const resultado = await page.evaluate(async () => {
    // o menor modulo valido que existe, so o cabecalho
    const minimo = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])

    try {
      await WebAssembly.compile(minimo)
      return 'compila'
    } catch (erro) {
      return String(erro)
    }
  })

  expect(resultado, 'o CSP esta bloqueando WebAssembly, o Argon2id nao vai rodar').toBe('compila')
})

// esse ja quebrou: a tela mandava o algoritmo escolhido quando era mensagem,
// mas esquecia dele quando era arquivo. a pessoa marcava "mais duro de
// quebrar" e recebia um arquivo com PBKDF2, sem nenhum aviso
test('escolher Argon2id num arquivo gera mesmo um arquivo Argon2id', async ({ page }) => {
  await abrir(page, '/encrypt')

  await escolher(page, 'segredo.txt', Buffer.from('o pin do cofre e 4417'))
  await page.getByRole('button', { name: /Argon2id/ }).click()
  await page.getByLabel('Senha', { exact: true }).fill(SENHA)
  await page.getByLabel('Digita de novo').fill(SENHA)
  await page.getByRole('button', { name: 'Lacrar', exact: true }).click()

  await expect(page.getByText('Lacrado e pronto.')).toBeVisible({ timeout: 60_000 })

  const lacrado = await baixar(page, /Baixar arquivo lacrado/)

  expect(lacrado.bytes.subarray(0, 4).toString()).toBe('CGPH')
  // byte 5 e o algoritmo: 1 e PBKDF2, 2 e Argon2id
  expect(lacrado.bytes[5], 'o arquivo saiu com PBKDF2 mesmo tendo pedido Argon2id').toBe(2)

  // e tem que abrir de volta, senao a gravacao do byte nao serviu de nada
  await abrir(page, '/decrypt')
  await escolher(page, lacrado.nome, lacrado.bytes)
  await page.getByLabel('Senha', { exact: true }).fill(SENHA)
  await page.getByRole('button', { name: 'Abrir', exact: true }).click()

  await expect(page.getByText('Aberto. Tá aqui.')).toBeVisible({ timeout: 60_000 })

  const devolvido = await baixar(page, /Baixar o original/)

  expect(devolvido.bytes.toString()).toBe('o pin do cofre e 4417')
})

test('sem Argon2id o arquivo continua saindo com PBKDF2', async ({ page }) => {
  await abrir(page, '/encrypt')

  await escolher(page, 'segredo.txt', Buffer.from('teste'))
  await page.getByLabel('Senha', { exact: true }).fill(SENHA)
  await page.getByLabel('Digita de novo').fill(SENHA)
  await page.getByRole('button', { name: 'Lacrar', exact: true }).click()

  await expect(page.getByText('Lacrado e pronto.')).toBeVisible({ timeout: 60_000 })

  expect((await baixar(page, /Baixar arquivo lacrado/)).bytes[5]).toBe(1)
})

// na tela de abrir nao existe escolha entre PBKDF2 e Argon2id, porque o
// algoritmo esta gravado no arquivo. oferecer a escolha fazia a pessoa achar
// que precisava acertar alguma coisa
test('a tela de abrir nao oferece escolha que nao existe', async ({ page }) => {
  await abrir(page, '/encrypt')
  await expect(page.getByRole('button', { name: /Argon2id/ })).toBeVisible()

  await abrir(page, '/decrypt')
  await expect(page.getByRole('button', { name: /Argon2id/ })).toHaveCount(0)
  await expect(page.getByText('Lacrado neste site')).toBeVisible()
})

// o metodo decide se a senha e necessaria, entao ele vem antes dela na tela
test('o metodo aparece antes da senha', async ({ page }) => {
  await abrir(page, '/encrypt')
  await page.getByRole('button', { name: 'Mensagem', exact: true }).click()

  const metodo = await page.getByText('Proteção de verdade').boundingBox()
  const senha = await page.getByLabel('Senha', { exact: true }).boundingBox()

  expect(metodo?.y ?? 0).toBeLessThan(senha?.y ?? 0)

  // e escolher uma clássica sem chave faz o campo de senha sumir
  await page.getByRole('button', { name: 'ROT13', exact: true }).click()
  await expect(page.getByLabel('Senha', { exact: true })).toHaveCount(0)
})
