import { Anexo } from './tipos';

export interface ClausulaLocalizada {
  idAnexo: string;
  nmArquivo: string;
  tpDocumento: string;
  trecho: string;
}

const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

/**
 * Localiza, de forma DETERMINÍSTICA (sem IA), o parágrafo literal do
 * instrumento jurídico que fundamenta um alerta. Procura primeiro nos tipos
 * de documento preferidos (ex.: TERMO_SUSPENSAO), depois em qualquer anexo.
 * Documentos mais recentes têm prioridade (aditivos prevalecem sobre o original).
 */
export function localizarClausula(
  anexos: Anexo[],
  palavrasChave: string[],
  tiposPreferidos: string[] = [],
): ClausulaLocalizada | null {
  const chaves = palavrasChave.map(normalizar);
  const ordenados = [...anexos].sort((a, b) => {
    const pa = tiposPreferidos.indexOf(a.tpDocumento);
    const pb = tiposPreferidos.indexOf(b.tpDocumento);
    const ra = pa === -1 ? 99 : pa;
    const rb = pb === -1 ? 99 : pb;
    return ra !== rb ? ra - rb : a.dtUpload < b.dtUpload ? 1 : -1;
  });
  for (const anexo of ordenados) {
    const paragrafos = anexo.conteudo.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    const candidatos = paragrafos.filter((p) => chaves.some((c) => normalizar(p).includes(c)));
    // Prefere o parágrafo de CLÁUSULA (dispositivo) ao título/preâmbulo do documento.
    const achado = candidatos.find((p) => normalizar(p).startsWith('CLAUSULA')) ?? candidatos[0];
    if (achado) {
      return { idAnexo: anexo.idAnexo, nmArquivo: anexo.nmArquivo, tpDocumento: anexo.tpDocumento, trecho: achado };
    }
  }
  return null;
}
