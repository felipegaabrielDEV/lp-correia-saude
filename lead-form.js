/* ==========================================================================
   Formulário antes do WhatsApp
   Todo botão com data-wa abre esta janela. Depois de validar, a pessoa segue
   para o WhatsApp da Correia com a mensagem do botão + as respostas, e
   confirma o envio por lá. Sem JavaScript, os botões continuam indo direto ao
   WhatsApp (href montado em script.js).

   Eventos (eventos.js → GTM), com os nomes do guia do gestor de tráfego:
     form_open      abriu o formulário
     form_start     mexeu no primeiro campo
     form_error     tentou enviar com erro
     generate_lead  envio válido            → Meta: Lead · GA4: evento principal
     click_whatsapp seguiu para o WhatsApp  → Meta: Contact
   Perguntas (sugestão da Júlia, 16/12/2026): quem será atendido, nome e idade do paciente, principal necessidade,
   cidade e bairro, nome do responsável e WhatsApp. Tudo isso vai só na mensagem do WhatsApp. Para o rastreamento
   seguem apenas a posição do botão, a origem da visita e "quem será atendido" (que não é dado de saúde).
   O nome nunca vai para o dataLayer. O telefone só embaralhado (SHA-256), para
   as conversões otimizadas do Google Ads, e é apagado logo depois do evento.

   Origem da visita: na chegada, os parâmetros UTM são lidos e guardados na
   sessão (sessionStorage "correia_origin"). Se o gestor de tráfego passar links da
   Tintim por origem, basta preencher LINKS_POR_ORIGEM abaixo.
   ========================================================================== */
(function () {
    "use strict";
    const modal = document.getElementById("lead-modal");
    const form = document.getElementById("lead-form");
    if (!modal || !form) return;

    const janela = modal.querySelector(".lead-janela");
    const passo = document.getElementById("lead-passo");
    const sucesso = document.getElementById("lead-sucesso");
    /* Ordem = ordem das perguntas na tela (é a ordem usada para focar o primeiro erro). */
    const campos = {
        paciente: document.getElementById("lead-paciente"),
        pnome: form.elements.pnome,
        idade: form.elements.idade,
        necessidade: document.getElementById("lead-necessidade"),
        cidade: form.elements.cidade,
        bairro: form.elements.bairro,
        nome: form.elements.nome,
        whatsapp: form.elements.whatsapp
    };
    const marcadas = nome => [...form.querySelectorAll(`input[name="${nome}"]:checked`)].map(el => el.nextElementSibling.textContent.trim());
    const limpa = valor => valor.trim().replace(/\s+/g, " ");
    const anos = valor => { const n = parseInt(valor.replace(/\D/g, ""), 10); return n >= 1 && n <= 120 ? n : 0; };
    const valorDe = nome => form.elements[nome]?.value || ""; // nos grupos de opção, devolve a opção marcada
    const textoDaEscolha = nome => form.querySelector(`input[name="${nome}"]:checked`)?.nextElementSibling?.textContent.trim() || "";
    const track = (evento, params) => { if (typeof window.correiaTrack === "function") window.correiaTrack(evento, params); };

    /* ---------- Origem da visita (UTM) ----------
       Reconhece anúncio do Meta, Google Ads, bio do Instagram e perfil do Google. Guarda só na sessão do navegador. */
    const LINKS_POR_ORIGEM = {
        // Links da Tintim por origem, quando o gestor de tráfego enviar. Ex.: meta_ads: "https://tintim.link/whatsapp/…"
    };
    function resolverOrigem(fonte, meio) {
        const f = (fonte || "").toLowerCase();
        const m = (meio || "").toLowerCase();
        if (["facebook", "fb", "instagram", "ig", "meta"].includes(f) && ["paid_social", "paid", "cpc", "ads"].includes(m)) return "meta_ads";
        if (f === "google" && ["cpc", "paid", "ads"].includes(m)) return "google_ads";
        if (["instagram", "ig"].includes(f) && ["organic", "organic_social", "bio", "social"].includes(m)) return "instagram_bio";
        if (f === "google" && ["organic", "perfil", "gbp", "maps"].includes(m)) return "google_perfil";
        return "";
    }
    try {
        const q = new URLSearchParams(location.search);
        const origem = resolverOrigem(q.get("utm_source"), q.get("utm_medium"));
        if (origem) sessionStorage.setItem("correia_origin", origem);
    } catch (erro) { }
    const origemDaVisita = () => { try { return sessionStorage.getItem("correia_origin") || "direto"; } catch (erro) { return "direto"; } };

    /* ---------- Posição do botão no rastreamento ----------
       A posição vem de data-wa-origin. A queixa ou o tratamento de interesse não são perguntados nem enviados às
       plataformas de anúncio (regra de privacidade do projeto): quem conta o motivo é a própria pessoa, na conversa. */
    const posicaoRastreio = origem => origem;

    /* ---------- Telefone: máscara e validação (DDD + fixo ou celular) ---------- */
    const digitos = valor => valor.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "").slice(0, 11);
    function formatarTelefone(valor) {
        const d = digitos(valor);
        if (d.length <= 2) return d.length ? `(${d}` : "";
        if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
        if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
        return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    }
    function telefoneValido(valor) {
        const d = digitos(valor);
        if (d.length !== 10 && d.length !== 11) return false;
        if (+d.slice(0, 2) < 11 || d[2] === "0") return false;
        return d.length === 10 || d[2] === "9";
    }

    /* Conversões otimizadas do Google Ads: o telefone vai só embaralhado (SHA-256 do formato +55DDDNÚMERO),
       calculado enquanto a pessoa digita para já estar pronto no envio. O GTM só usa com consentimento de marketing. */
    let hashTelefone = "";
    let telefoneDoHash = "";
    const e164 = valor => telefoneValido(valor) ? `+55${digitos(valor)}` : "";
    function calcularHash() {
        const tel = e164(campos.whatsapp.value);
        if (!tel || tel === telefoneDoHash || !(window.crypto && crypto.subtle)) return;
        crypto.subtle.digest("SHA-256", new TextEncoder().encode(tel)).then(buffer => {
            hashTelefone = [...new Uint8Array(buffer)].map(b => b.toString(16).padStart(2, "0")).join("");
            telefoneDoHash = tel;
        }).catch(() => { });
    }
    campos.whatsapp.addEventListener("input", () => {
        campos.whatsapp.value = formatarTelefone(campos.whatsapp.value);
        calcularHash();
    });

    /* ---------- Validação ---------- */
    const regras = {
        paciente: () => Boolean(valorDe("paciente")),
        pnome: () => limpa(campos.pnome.value).length >= 2,
        idade: () => anos(campos.idade.value) > 0,
        necessidade: () => marcadas("necessidade").length > 0,
        cidade: () => limpa(campos.cidade.value).length >= 2,
        bairro: () => limpa(campos.bairro.value).length >= 2,
        nome: () => limpa(campos.nome.value).length >= 2,
        whatsapp: () => telefoneValido(campos.whatsapp.value)
    };

    /* ---------- Progresso ----------
       Seis perguntas: quem será atendido, nome, idade, necessidade, onde mora (cidade + bairro) e contato (nome + WhatsApp).
       Cada uma conta quando está válida. Só mexe na barra; não envia nada a ninguém. */
    const progresso = document.getElementById("lead-progresso");
    const preenche = document.getElementById("lead-progresso-preenche");
    const perguntas = [["paciente"], ["pnome"], ["idade"], ["necessidade"], ["cidade", "bairro"], ["nome", "whatsapp"]];
    function atualizarProgresso() {
        const feitas = perguntas.filter(grupo => grupo.every(nome => regras[nome]())).length;
        if (preenche) preenche.style.width = (feitas / perguntas.length * 100) + "%";
        if (progresso) progresso.setAttribute("aria-valuenow", String(feitas));
    }
    form.addEventListener("input", atualizarProgresso);
    form.addEventListener("change", atualizarProgresso);

    /* Quando o próprio paciente preenche, o "responsável" é ele mesmo: o campo passa a pedir "Seu nome". */
    campos.paciente.addEventListener("change", () => {
        campos.nome.placeholder = valorDe("paciente") === "proprio" ? "Seu nome" : "Nome do responsável";
    });
    const erroDe = nome => document.getElementById(`lead-${nome}-erro`);

    function marcarErro(nome, mostrar) {
        const campo = campos[nome];
        const erro = erroDe(nome);
        campo.classList.toggle("invalido", mostrar);
        // A mensagem só fica ligada ao campo enquanto há erro (senão o leitor de tela a anunciaria sempre)
        if (mostrar) campo.setAttribute("aria-describedby", erro.id);
        else campo.removeAttribute("aria-describedby");
        if (campo.tagName === "INPUT") campo.setAttribute("aria-invalid", String(mostrar));
        erro.hidden = !mostrar;
    }

    Object.keys(campos).forEach(nome => {
        const alvo = campos[nome];
        const reconferir = () => { if (alvo.classList.contains("invalido")) marcarErro(nome, !regras[nome]()); };
        alvo.addEventListener("input", reconferir);
        alvo.addEventListener("change", reconferir);
        if (alvo.tagName === "INPUT") alvo.addEventListener("blur", () => { if (alvo.value) marcarErro(nome, !regras[nome]()); });
    });

    // Início do formulário: primeira alteração em qualquer campo, uma vez por abertura
    let origemBotao = "sem_posicao";
    let comecou = false;
    form.addEventListener("input", () => { if (!comecou) { comecou = true; track("form_start", { form_id: "whatsapp_lead", cta_position: posicaoRastreio(origemBotao) }); } });
    form.addEventListener("change", () => { if (!comecou) { comecou = true; track("form_start", { form_id: "whatsapp_lead", cta_position: posicaoRastreio(origemBotao) }); } });

    /* ---------- Abrir e fechar ---------- */
    let quemAbriu = null;
    const focaveis = () => [...janela.querySelectorAll("button, input, a[href]")].filter(el => !el.disabled && el.offsetParent !== null);

    function mostrarPasso(feito) {
        passo.hidden = feito;
        sucesso.hidden = !feito;
        janela.setAttribute("aria-labelledby", feito ? "lead-sucesso-titulo" : "lead-titulo");
        if (feito) janela.removeAttribute("aria-describedby");
        else janela.setAttribute("aria-describedby", "lead-intro");
    }

    function abrir(botao) {
        quemAbriu = botao;
        origemBotao = botao.dataset.waOrigin || "sem_posicao";
        comecou = false;
        atualizarProgresso();
        mostrarPasso(false);
        modal.hidden = false;
        document.body.classList.add("lead-aberto");
        requestAnimationFrame(() => modal.classList.add("aberto"));
        track("form_open", { form_id: "whatsapp_lead", cta_position: posicaoRastreio(origemBotao) });
        setTimeout(() => form.querySelector('input[name="paciente"]').focus({ preventScroll: true }), 60);
    }

    function fechar() {
        modal.classList.remove("aberto");
        document.body.classList.remove("lead-aberto");
        modal.hidden = true;
        if (quemAbriu && document.contains(quemAbriu)) quemAbriu.focus({ preventScroll: true });
    }

    document.addEventListener("click", evento => {
        const botao = evento.target.closest("[data-wa]");
        if (!botao || modal.contains(botao)) return;
        evento.preventDefault();
        abrir(botao);
    });
    modal.querySelectorAll("[data-lead-fechar]").forEach(el => el.addEventListener("click", fechar));

    document.addEventListener("keydown", evento => {
        if (modal.hidden) return;
        if (evento.key === "Escape") fechar();
        if (evento.key === "Tab") {
            const itens = focaveis();
            const primeiro = itens[0];
            const ultimo = itens[itens.length - 1];
            if (evento.shiftKey && document.activeElement === primeiro) { evento.preventDefault(); ultimo.focus(); }
            else if (!evento.shiftKey && document.activeElement === ultimo) { evento.preventDefault(); primeiro.focus(); }
        }
    });

    /* ---------- Envio: valida, registra e segue para o WhatsApp ---------- */
    form.addEventListener("submit", evento => {
        evento.preventDefault();
        const invalidos = Object.keys(regras).filter(nome => !regras[nome]());
        Object.keys(regras).forEach(nome => marcarErro(nome, invalidos.includes(nome)));
        if (invalidos.length) {
            const primeiro = campos[invalidos[0]];
            (primeiro.tagName === "FIELDSET" ? primeiro.querySelector("input") : primeiro).focus();
            track("form_error", { form_id: "whatsapp_lead", error_fields: invalidos.join(",") });
            return;
        }

        const respostas = {
            nome: limpa(campos.nome.value),
            whatsapp: formatarTelefone(campos.whatsapp.value),
            paciente: valorDe("paciente")
        };
        // Só para a mensagem do WhatsApp. Nada daqui vai para o rastreamento (a necessidade é dado de saúde).
        const proprio = respostas.paciente === "proprio";
        const wa = window.correiaWhats || {};
        const mensagem = [
            wa.mensagem ? wa.mensagem(origemBotao) : "Olá! Vim pelo site da Correia e quero agendar uma avaliação de fisioterapia em casa.",
            "",
            `*Quem será atendido:* ${textoDaEscolha("paciente")}`,
            `*Paciente:* ${limpa(campos.pnome.value)}`,
            `*Idade:* ${anos(campos.idade.value)} anos`,
            `*Principal necessidade:* ${marcadas("necessidade").join(", ")}`,
            `*Onde mora:* ${limpa(campos.bairro.value)}, ${limpa(campos.cidade.value)}`,
            `*${proprio ? "Nome" : "Responsável"}:* ${respostas.nome}`,
            `*WhatsApp:* ${respostas.whatsapp}`
        ].join("\n");
        const origem = origemDaVisita();
        const numero = wa.numero || (document.querySelector('meta[name="whatsapp-number"]')?.content || "").replace(/\D/g, "");
        const base = LINKS_POR_ORIGEM[origem] || (numero ? `https://wa.me/${numero}` : "https://wa.me/");
        const url = `${base}${base.includes("?") ? "&" : "?"}text=${encodeURIComponent(mensagem)}`;

        // Rastreamento: só as respostas de múltipla escolha (quem será atendido não é dado de saúde).
        // O nome nunca vai; o telefone só embaralhado, e é apagado do dataLayer logo depois.
        const lead = {
            form_id: "whatsapp_lead",
            cta_position: posicaoRastreio(origemBotao),
            perfil_paciente: respostas.paciente,
            visit_origin: origem
        };
        if (hashTelefone && telefoneDoHash === e164(campos.whatsapp.value)) lead.ec_phone_sha256 = hashTelefone;
        track("generate_lead", lead);
        if (lead.ec_phone_sha256) (window.dataLayer = window.dataLayer || []).push({ ec_phone_sha256: undefined });
        track("click_whatsapp", { cta_position: posicaoRastreio(origemBotao), link_url: base });

        const aba = window.open(url, "_blank");
        if (aba) aba.opener = null;
        else window.location.href = url; // o navegador bloqueou a nova aba: abre na mesma
        form.reset();
        hashTelefone = telefoneDoHash = "";
        Object.keys(campos).forEach(nome => marcarErro(nome, false));
        campos.nome.placeholder = "Nome do responsável";
        atualizarProgresso();

        // Confirmação no lugar do formulário, com o link caso o WhatsApp não tenha aberto
        document.getElementById("lead-sucesso-nome").textContent = `, ${respostas.nome.split(" ")[0]}`;
        document.getElementById("lead-sucesso-link").href = url;
        mostrarPasso(true);
        janela.scrollTop = 0;
        document.getElementById("lead-sucesso-titulo").focus({ preventScroll: true });
    });
})();
