import { validarInicio } from '@cartao/shared/domain';
import {
  MENSAGENS_PACIENTE,
  NOME_PACIENTE_MAX,
  telefoneValido,
  type DataLocal,
  type Paciente,
} from '@cartao/shared/models';
import { novoId } from '../../../core/dados/ids';
import type { CamposPaciente, CamposRascunho } from '../../../core/terapeuta/pacientes';

/** O formulário da ficha: o texto como está nos campos. */
export type FormPaciente = CamposRascunho;
export type ContatoForm = FormPaciente['contatos'][number];

export interface ErrosDoForm {
  nome?: string;
  inicioEm?: string;
  /** Erro do telefone, por id do contato. */
  telefones: Record<string, string>;
}

export const SEM_ERROS: ErrosDoForm = { telefones: {} };

export const formVazio = (): FormPaciente => ({ nome: '', inicioEm: '', observacao: '', contatos: [] });

export const contatoVazio = (): ContatoForm => ({ id: novoId(), nome: '', relacao: '', telefone: '' });

/** Bloco em que nada foi escrito: é descartado sem perguntar. */
export function contatoEmBranco(c: ContatoForm): boolean {
  return !c.nome.trim() && !c.relacao.trim() && !c.telefone.trim();
}

export function temConteudo(form: FormPaciente): boolean {
  return !!(form.nome || form.inicioEm || form.observacao) || !form.contatos.every(contatoEmBranco);
}

export function erroDoNome(nome: string): string | undefined {
  if (!nome) return MENSAGENS_PACIENTE.semNome;
  const limpo = nome.trim();
  return !limpo || limpo.length > NOME_PACIENTE_MAX ? MENSAGENS_PACIENTE.tamanhoNome : undefined;
}

export function erroDoInicio(inicioEm: string, hoje: DataLocal): string | undefined {
  return inicioEm && !validarInicio(inicioEm, hoje) ? MENSAGENS_PACIENTE.inicioFuturo : undefined;
}

export function errosDoForm(form: FormPaciente, hoje: DataLocal): ErrosDoForm {
  const telefones: Record<string, string> = {};
  for (const c of form.contatos) {
    if (!contatoEmBranco(c) && !telefoneValido(c.telefone.trim())) telefones[c.id] = MENSAGENS_PACIENTE.telefone;
  }
  return { nome: erroDoNome(form.nome), inicioEm: erroDoInicio(form.inicioEm, hoje), telefones };
}

export function temErros(erros: ErrosDoForm): boolean {
  return !!(erros.nome || erros.inicioEm || Object.keys(erros.telefones).length);
}

/** Um contato pronto para gravar: sem espaços sobrando e sem campos vazios. */
export function contatoParaGravar(c: ContatoForm): CamposPaciente['contatos'][number] {
  const nome = c.nome.trim();
  const relacao = c.relacao.trim();
  return { id: c.id, ...(nome ? { nome } : {}), ...(relacao ? { relacao } : {}), telefone: c.telefone.trim() };
}

/** Campos do paciente a partir de um formulário sem erros. Vazio vira `undefined` (apaga o que havia). */
export function camposDoForm(form: FormPaciente): CamposPaciente {
  return {
    nome: form.nome.trim(),
    inicioEm: form.inicioEm || undefined,
    observacao: form.observacao.trim() ? form.observacao : undefined,
    contatos: form.contatos.filter((c) => !contatoEmBranco(c)).map(contatoParaGravar),
  };
}

/** O formulário preenchido com o que está na ficha. */
export function formDoPaciente(p: Paciente): FormPaciente {
  return {
    nome: p.nome,
    inicioEm: p.inicioEm ?? '',
    observacao: p.observacao ?? '',
    contatos: p.contatos.map((c) => ({
      id: c.id,
      nome: c.nome ?? '',
      relacao: c.relacao ?? '',
      telefone: c.telefone,
    })),
  };
}

/** Os contatos preenchidos cujo telefone não vale. */
export function contatosComErro(form: FormPaciente): ContatoForm[] {
  return form.contatos.filter((c) => !contatoEmBranco(c) && !telefoneValido(c.telefone.trim()));
}

/**
 * O que dá para gravar agora, no salvamento automático: nome ou data com erro
 * não entram (vale o que já estava), e um contato com o telefone pela metade
 * fica como estava antes (se for novo, ainda não entra).
 */
export function camposParaAtualizar(form: FormPaciente, atual: Paciente, hoje: DataLocal): CamposPaciente {
  const campos = camposDoForm(form);
  return {
    nome: erroDoNome(form.nome) ? atual.nome : campos.nome,
    inicioEm: erroDoInicio(form.inicioEm, hoje) ? atual.inicioEm : campos.inicioEm,
    observacao: campos.observacao,
    contatos: form.contatos.flatMap((c) => {
      if (contatoEmBranco(c)) return [];
      const antes = atual.contatos.find((a) => a.id === c.id);
      if (!telefoneValido(c.telefone.trim())) return antes ? [antes] : [];
      // Mantém campos que uma versão mais nova do app tenha gravado no contato.
      const { nome: _, relacao: __, ...resto } = antes ?? {};
      return [{ ...resto, ...contatoParaGravar(c) }];
    }),
  };
}

/** A gravação mudaria alguma coisa na ficha? */
export function mudaAFicha(campos: CamposPaciente, atual: Paciente): boolean {
  const chave = (c: CamposPaciente) =>
    JSON.stringify([c.nome, c.inicioEm, c.observacao, c.contatos.map((x) => [x.id, x.nome, x.relacao, x.telefone])]);
  return chave(campos) !== chave(atual);
}
