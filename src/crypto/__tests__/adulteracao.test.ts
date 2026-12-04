import { describe, expect, it } from 'vitest'
import { decryptBlob, encryptBlob } from '../core'
import { gerarPar, trancarPara, abrirCom } from '../keys'
import { CHUNK_BYTES, HEADER_BYTES, IV_BYTES } from '../format'

const noop = () => {}

// um arquivo com mais de um bloco, pra dar pra mexer na ordem e no fim deles
const grande = async () => {
  const original = new Uint8Array(CHUNK_BYTES * 2 + 100).map((_, i) => i % 251)
  const blob = new Blob([original as BlobPart])

  const lacrado = await encryptBlob(
    blob,
    { name: 'grande.bin', type: '', size: blob.size },
    'senha',
    noop
  )

  return { original, bytes: new Uint8Array(await lacrado.arrayBuffer()) }
}

// onde comeca cada registro dentro do arquivo lacrado
const limites = (bytes: Uint8Array) => {
  const saida: number[] = []
  let cursor = HEADER_BYTES

  while (cursor < bytes.length) {
    saida.push(cursor)
    const view = new DataView(bytes.buffer, bytes.byteOffset + cursor)
    cursor += IV_BYTES + 4 + view.getUint32(IV_BYTES, false)
  }

  return saida
}

describe('arquivo lacrado que alguem mexeu no caminho', () => {
  // esse passou despercebido por um tempo: cortar o fim nao dava erro nenhum,
  // o site abria e devolvia um arquivo menor dizendo que estava tudo certo
  it('recusa arquivo com o fim cortado', async () => {
    const { bytes } = await grande()
    const inicios = limites(bytes)

    expect(inicios.length).toBeGreaterThan(2)

    const cortado = new Blob([bytes.slice(0, inicios[inicios.length - 1]) as BlobPart])

    await expect(decryptBlob(cortado, 'senha', noop)).rejects.toMatchObject({
      code: 'corrupted'
    })
  })

  it('recusa arquivo cortado no meio de um bloco', async () => {
    const { bytes } = await grande()
    const cortado = new Blob([bytes.slice(0, bytes.length - 50) as BlobPart])

    await expect(decryptBlob(cortado, 'senha', noop)).rejects.toMatchObject({
      code: 'corrupted'
    })
  })

  it('recusa arquivo com um byte trocado no conteudo', async () => {
    const { bytes } = await grande()
    const mexido = bytes.slice()
    const alvo = limites(bytes)[1] + IV_BYTES + 4 + 10

    mexido[alvo] = mexido[alvo] ^ 0x01

    await expect(decryptBlob(new Blob([mexido as BlobPart]), 'senha', noop)).rejects.toMatchObject({
      code: 'wrong-password'
    })
  })

  it('recusa arquivo com a ordem dos blocos trocada', async () => {
    const { bytes } = await grande()
    const inicios = limites(bytes)

    const bloco = (i: number) =>
      bytes.slice(inicios[i], i + 1 < inicios.length ? inicios[i + 1] : bytes.length)

    // o cabecalho, o bloco 0, e depois o 2 antes do 1
    const trocado = new Blob([
      bytes.slice(0, HEADER_BYTES) as BlobPart,
      bloco(0) as BlobPart,
      bloco(2) as BlobPart,
      bloco(1) as BlobPart
    ])

    await expect(decryptBlob(trocado, 'senha', noop)).rejects.toMatchObject({
      code: 'wrong-password'
    })
  })

  it('o mesmo vale pro arquivo do chaveiro', async () => {
    const ana = await gerarPar()
    const conteudo = new Uint8Array(CHUNK_BYTES + 50)
    const blob = new Blob([conteudo as BlobPart])

    const lacrado = await trancarPara(
      blob,
      { name: 'x.bin', type: '', size: blob.size },
      ana.publica,
      noop
    )

    const bytes = new Uint8Array(await lacrado.arrayBuffer())
    const cortado = new Blob([bytes.slice(0, bytes.length - 60) as BlobPart])

    await expect(abrirCom(cortado, ana.privada, noop)).rejects.toMatchObject({
      code: 'corrupted'
    })
  })

  it('o arquivo inteiro continua abrindo normal', async () => {
    const { original, bytes } = await grande()
    const aberto = await decryptBlob(new Blob([bytes as BlobPart]), 'senha', noop)
    const devolvido = new Uint8Array(await aberto.blob.arrayBuffer())

    expect(devolvido.length).toBe(original.length)
    expect(devolvido[0]).toBe(original[0])
    expect(devolvido[devolvido.length - 1]).toBe(original[original.length - 1])
  })
})
