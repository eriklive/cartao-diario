import {
  FalhaAoDecifrar,
  ITERACOES_PBKDF2,
  PinIncorreto,
  cifrarJson,
  deBase64,
  decifrarJson,
  derivarChave,
  desembrulharChave,
  embrulharChave,
  gerarChaveDados,
  gerarSal,
  paraBase64,
} from './cripto';

/** Iterações baixas nos testes de ida e volta; o padrão é conferido sem derivar. */
const RAPIDO = 1_000;

describe('cripto do modo terapeuta', () => {
  it('o padrão é 600.000 iterações', () => {
    expect(ITERACOES_PBKDF2).toBe(600_000);
    expect(derivarChave.length).toBe(2); // iterações é parâmetro opcional
  });

  it('derivarChave sem iterações pede 600.000 ao PBKDF2', async () => {
    const espiao = vi.spyOn(globalThis.crypto.subtle, 'deriveKey').mockResolvedValue({} as CryptoKey);
    try {
      await derivarChave('482915', gerarSal());
      expect(espiao).toHaveBeenCalledTimes(1);
      expect(espiao.mock.calls[0][0]).toMatchObject({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600_000 });
    } finally {
      espiao.mockRestore();
    }
  });

  it('AAD vazio é recusado ao cifrar e ao decifrar', async () => {
    const chave = await gerarChaveDados();
    await expect(cifrarJson(chave, { a: 1 }, '')).rejects.toThrow('AAD obrigatório');
    const cifrado = await cifrarJson(chave, { a: 1 }, 'x');
    await expect(decifrarJson(chave, cifrado, '')).rejects.toThrow('AAD obrigatório');
  });

  it('PIN certo desembrulha e decifra; PIN errado é PinIncorreto', async () => {
    const sal = gerarSal();
    const dados = await gerarChaveDados();
    const embrulhada = await embrulharChave(dados, await derivarChave('482915', sal, RAPIDO));
    const doc = { tipo: 'perfil-terapeuta', nome: 'Ana Ávila' };
    const cifrado = await cifrarJson(dados, doc, 'cd-terapeuta/v1/a');

    const aberta = await desembrulharChave(embrulhada, await derivarChave('482915', sal, RAPIDO));
    expect(await decifrarJson(aberta, cifrado, 'cd-terapeuta/v1/a')).toEqual(doc);

    await expect(desembrulharChave(embrulhada, await derivarChave('482916', sal, RAPIDO))).rejects.toBeInstanceOf(
      PinIncorreto,
    );
    // mesmo PIN com outro número de iterações é outra chave
    await expect(desembrulharChave(embrulhada, await derivarChave('482915', sal, RAPIDO + 1))).rejects.toBeInstanceOf(
      PinIncorreto,
    );
  });

  it('AAD de outro id não decifra', async () => {
    const chave = await gerarChaveDados();
    const cifrado = await cifrarJson(chave, { a: 1 }, 'cd-terapeuta/v1/A');
    await expect(decifrarJson(chave, cifrado, 'cd-terapeuta/v1/B')).rejects.toBeInstanceOf(FalhaAoDecifrar);
  });

  it('cifrado adulterado não decifra', async () => {
    const chave = await gerarChaveDados();
    const cifrado = await cifrarJson(chave, { a: 1 }, 'x');
    const dados = new Uint8Array(cifrado.dados.slice(0));
    dados[0] ^= 1;
    await expect(decifrarJson(chave, { iv: cifrado.iv, dados: dados.buffer }, 'x')).rejects.toBeInstanceOf(
      FalhaAoDecifrar,
    );
  });

  it('duas cifragens do mesmo valor têm IVs e cifrados diferentes', async () => {
    const chave = await gerarChaveDados();
    const a = await cifrarJson(chave, { a: 1 }, 'x');
    const b = await cifrarJson(chave, { a: 1 }, 'x');
    expect(a.iv).toHaveLength(12);
    expect(paraBase64(a.iv)).not.toBe(paraBase64(b.iv));
    expect(paraBase64(a.dados)).not.toBe(paraBase64(b.dados));
  });

  it('chave do PIN e chave de dados aberta não são extraíveis', async () => {
    const sal = gerarSal();
    expect(sal).toHaveLength(16);
    const kek = await derivarChave('482915', sal, RAPIDO);
    expect(kek.extractable).toBe(false);
    const dados = await gerarChaveDados();
    expect(dados.extractable).toBe(true);
    const embrulhada = await embrulharChave(dados, kek);
    expect((await desembrulharChave(embrulhada, kek)).extractable).toBe(false);
    expect((await desembrulharChave(embrulhada, kek, true)).extractable).toBe(true);
  });

  it('trocar o PIN só reembrulha: o que já foi cifrado continua abrindo', async () => {
    const salAntigo = gerarSal();
    const dados = await gerarChaveDados();
    const cifrado = await cifrarJson(dados, [1, 2, 3], 'id');
    const embrulhada = await embrulharChave(dados, await derivarChave('482915', salAntigo, RAPIDO));

    const paraTroca = await desembrulharChave(embrulhada, await derivarChave('482915', salAntigo, RAPIDO), true);
    const salNovo = gerarSal();
    const nova = await embrulharChave(paraTroca, await derivarChave('730264', salNovo, RAPIDO));

    const aberta = await desembrulharChave(nova, await derivarChave('730264', salNovo, RAPIDO));
    expect(await decifrarJson(aberta, cifrado, 'id')).toEqual([1, 2, 3]);
  });

  it('senha com acento abre em qualquer forma de normalização', async () => {
    const sal = gerarSal();
    const chave = await gerarChaveDados();
    const embrulhada = await embrulharChave(chave, await derivarChave('café com pão', sal, RAPIDO));
    const decomposta = 'café com pão'.normalize('NFD');
    await expect(desembrulharChave(embrulhada, await derivarChave(decomposta, sal, RAPIDO))).resolves.toBeDefined();
  });

  it('base64 de ida e volta', () => {
    const bytes = new Uint8Array(70_000).map((_, i) => i % 256);
    expect(deBase64(paraBase64(bytes))).toEqual(bytes);
    expect(paraBase64(new Uint8Array([0, 255]).buffer)).toBe('AP8=');
    expect(() => deBase64('não é base64!')).toThrow();
  });
});
