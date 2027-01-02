export const textoEncerrado = (nome: string) => `Acompanhamento de ${nome} encerrado.`;
export const textoVoltouParaAtivos = (nome: string) => `${nome} voltou para Ativos.`;
export const textoApagado = (nome: string) => `${nome} foi apagado(a) deste aparelho.`;

/** O que sai junto com a ficha. */
export function textoOQueSai(contatos: number): string {
  const junto = contatos === 1 ? ' e 1 contato de emergência' : ` e ${contatos} contatos de emergência`;
  return `Sai deste aparelho: a ficha${contatos ? junto : ''}. Não dá para desfazer.`;
}
