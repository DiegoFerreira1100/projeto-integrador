// ============================================
// UTILS.JS - Funções auxiliares compartilhadas
// - Datas SEMPRE em horário local (evita o bug de UTC)
// - Escape de HTML (evita injeção de código via nomes)
// ============================================

const Utils = (function() {

    // Escapa texto para ser usado dentro de HTML ou de atributos HTML
    function escapar(valor) {
        return String(valor ?? '').replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    }

    function pad(n) {
        return String(n).padStart(2, '0');
    }

    // Date -> "AAAA-MM-DD" usando o fuso local (toISOString usa UTC e erra à noite no Brasil)
    function paraISO(date) {
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    }

    function hojeISO() {
        return paraISO(new Date());
    }

    // "AAAA-MM-DD" -> Date no fuso local, à meia-noite
    // (new Date("2026-12-07") seria interpretado como UTC e viraria o dia anterior)
    function lerISO(str) {
        const [a, m, d] = String(str).split('-').map(Number);
        return new Date(a, (m || 1) - 1, d || 1);
    }

    function formatarData(str) {
        if (!str) return '';
        const [a, m, d] = String(str).split('-');
        return `${d}/${m}/${a}`;
    }

    // Texto -> identificador seguro para usar em ID de documento
    function slug(texto) {
        return String(texto ?? '')
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '') || 'x';
    }

    // Normaliza nomes digitados: tira espaços sobrando
    function limparNome(texto) {
        return String(texto ?? '').replace(/\s+/g, ' ').trim();
    }

    function mesmoNome(a, b) {
        return limparNome(a).toLocaleLowerCase('pt-BR') === limparNome(b).toLocaleLowerCase('pt-BR');
    }

    return { escapar, paraISO, hojeISO, lerISO, formatarData, slug, limparNome, mesmoNome };
})();

window.Utils = Utils;
