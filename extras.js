import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore, doc, updateDoc, getDoc, getDocs, writeBatch, serverTimestamp, increment, collection, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

let db, auth;
const vistos = new Map();   // uid -> último "online"
const digitando = new Map(); // conversa -> cancelar escuta

export function iniciarExtras(app) {
  if (db) return;
  db = getFirestore(app);
  auth = getAuth(app);
  onAuthStateChanged(auth, user => {
    if (!user) return;
    const marcar = () => updateDoc(doc(db, "publicUsers", user.uid),
      { online: document.hidden ? 0 : Date.now() }).catch(() => {});
    marcar();
    setInterval(() => { if (!document.hidden) marcar(); }, 25000);
    document.addEventListener("visibilitychange", marcar);
  });
}

// pontinho roxo sobre o avatar
export function observarOnline(elemento, uid, comFoto) {
  elemento.style.position = "relative";
  elemento.style.overflow = "visible";
  elemento.querySelectorAll("img").forEach(i => i.style.borderRadius = "50%");
  const ponto = document.createElement("i");
  ponto.style.cssText = "position:absolute;right:0;bottom:0;width:12px;height:12px;border-radius:50%;background:#8b5cf6;border:2px solid #fff;display:none";
  elemento.append(ponto);
  if (!vistos.has(uid)) {
    const v = { dados: {}, ouvintes: new Set() };
    vistos.set(uid, v);
    onSnapshot(doc(db, "publicUsers", uid), s => { v.dados = s.data() || {}; v.ouvintes.forEach(f => f()); });
    setInterval(() => v.ouvintes.forEach(f => f()), 20000);
  }
  const v = vistos.get(uid);
  const atualizar = () => {
    ponto.style.display = Date.now() - (v.dados.online || 0) < 60000 ? "block" : "none";
    if (comFoto) comFoto(v.dados);
  };
  v.ouvintes.add(atualizar);
  atualizar();
}

// "digitando..." na lista de conversas
export function observarDigitando(conversaId, texto) {
  digitando.get(conversaId)?.();
  const normal = texto.textContent;
  let sumir;
  const voltarTexto = () => { texto.textContent = normal; texto.style.color = ""; };
  digitando.set(conversaId, onSnapshot(collection(db, "conversations", conversaId, "typing"), s => {
    const outro = s.docs.some(d => d.id !== auth.currentUser?.uid);
    texto.textContent = outro ? "digitando..." : normal;
    texto.style.color = outro ? "#8b5cf6" : "";
    clearTimeout(sumir);
    sumir = setTimeout(voltarTexto, 4000);
  }, () => {}));
}

// conversas recentes em círculos na página inicial
export function mostrarRecentes(app) {
  iniciarExtras(app);
  const lista = document.getElementById("dm-list");
  if (!lista) return;
  lista.style.cssText = "display:flex;gap:14px;overflow-x:auto";
  onAuthStateChanged(auth, user => {
    if (!user) return;
    onSnapshot(query(collection(db, "conversations"), where("participants", "array-contains", user.uid)), s => {
      const recentes = s.docs.map(d => ({ id: d.id, ...d.data() }))
        .filter(c => !c.hiddenFor?.includes(user.uid))
        .sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0))
        .slice(0, 15);
      lista.replaceChildren();
      const vazio = document.getElementById("empty-friends");
      if (vazio) vazio.style.display = recentes.length ? "none" : "";
      for (const c of recentes) {
        const grupo = c.type === "group";
        const outro = c.participants.find(u => u !== user.uid);
        const link = document.createElement("a");
        link.href = "chat.html?" + (grupo ? "grupo=" + c.id : "uid=" + outro);
        link.style.cssText = "flex:0 0 64px;text-align:center;text-decoration:none;color:inherit;font-size:12px";
        const bola = document.createElement("div");
        const foto = document.createElement("div");
        foto.style.cssText = "width:58px;height:58px;border-radius:50%;background:#ddd center/cover;line-height:58px;font-size:22px;color:#333";
        const nome = document.createElement("div");
        nome.style.cssText = "overflow:hidden;white-space:nowrap;text-overflow:ellipsis";
        const preencher = d => {
          nome.textContent = d.displayName || d.name || "Grupo";
          foto.textContent = d.photoURL ? "" : nome.textContent.charAt(0).toUpperCase();
          if (d.photoURL) foto.style.backgroundImage = `url("${d.photoURL}")`;
        };
        bola.style.cssText = "width:58px;margin:auto";
        bola.append(foto);
        link.append(bola, nome);
        lista.append(link);
        if (grupo) preencher(c); else observarOnline(bola, outro, preencher);
      }
    });
  });
}

// bio com links roxos, botão "Abrir link" e edição ao tocar
export function mostrarBio(app, el, texto) {
  iniciarExtras(app);
  el.replaceChildren();
  el.style.whiteSpace = "pre-wrap";
  let primeiro = null;
  for (const parte of (texto || "Toque para adicionar uma bio").split(/(https?:\/\/\S+)/)) {
    const span = document.createElement("span");
    span.textContent = parte;
    if (/^https?:\/\//.test(parte)) { span.style.color = "#8b5cf6"; primeiro ||= parte; }
    el.append(span);
  }
  if (primeiro) {
    const abrir = document.createElement("button");
    abrir.type = "button";
    abrir.textContent = "Abrir link";
    abrir.style.cssText = "display:block;margin:8px auto 0;padding:8px 16px;border:0;border-radius:20px;background:#8b5cf6;color:#fff";
    abrir.onclick = e => { e.stopPropagation(); window.open(primeiro, "_blank"); };
    el.append(abrir);
  }
  el.onclick = () => editarBio(app, el, texto || "");
}

function editarBio(app, el, atual) {
  const fundo = document.createElement("div");
  fundo.style.cssText = "position:fixed;inset:0;z-index:9999;background:#000a;display:grid;place-content:center;gap:10px";
  const campo = document.createElement("textarea");
  campo.value = atual;
  campo.maxLength = 200;
  campo.style.cssText = "width:80vw;height:120px;padding:10px;border-radius:12px;font-size:16px";
  const salvar = document.createElement("button");
  salvar.textContent = "Salvar bio";
  const cancelar = document.createElement("button");
  cancelar.textContent = "Cancelar";
  for (const b of [salvar, cancelar]) b.style.cssText = "padding:12px;border:0;border-radius:12px";
  cancelar.onclick = () => fundo.remove();
  salvar.onclick = async () => {
    const bio = campo.value.trim();
    const uid = auth.currentUser.uid;
    const lote = writeBatch(db);
    lote.update(doc(db, "users", uid), { bio });
    lote.update(doc(db, "publicUsers", uid), { bio });
    try {
      await lote.commit();
      fundo.remove();
      mostrarBio(app, el, bio);
    } catch {
      salvar.textContent = "Erro: confira as regras";
    }
  };
  fundo.append(campo, salvar, cancelar);
  document.body.append(fundo);
}

// ===== Tema por conversa (salvo só neste aparelho) =====
const lerTema = id => { try { return JSON.parse(localStorage.getItem("tema_" + id)) || {}; } catch { return {}; } };

export function aplicarTema(id) {
  let estilo = document.getElementById("temaChat");
  if (!estilo) { estilo = document.createElement("style"); estilo.id = "temaChat"; document.head.append(estilo); }
  const t = lerTema(id);
  estilo.textContent =
    (t.meu ? `#chatScreen .own-message .message-bubble{background:${t.meu}}` : "") +
    (t.outro ? `#chatScreen .message-row:not(.own-message) .message-bubble{background:${t.outro};color:#fff}` : "") +
    (t.fundo ? `#chatScreen .chat-messages{background:url("${t.fundo}") center/cover}` : "");
}

function tela(titulo) {
  const t = document.createElement("div");
  t.className = "meru-tela";
  t.style.cssText = "position:fixed;inset:0;z-index:9999;overflow:auto;padding:20px;background:#15121f;color:#fff;text-align:center";
  const fechar = document.createElement("button");
  fechar.textContent = "‹ Voltar";
  fechar.style.cssText = "display:block;border:0;background:none;color:#fff;font-size:18px";
  fechar.onclick = () => t.remove();
  const h = document.createElement("h2");
  h.textContent = titulo;
  t.append(fechar, h);
  document.body.append(t);
  return t;
}

export function abrirTema(id) {
  const t = tela("Tema da conversa");
  const salvar = mudanca => {
    try {
      localStorage.setItem("tema_" + id, JSON.stringify({ ...lerTema(id), ...mudanca }));
      aplicarTema(id);
    } catch { alert("Imagem grande demais."); }
  };
  for (const [rotulo, chave] of [["Meus balões", "meu"], ["Balões dos outros", "outro"]]) {
    const p = document.createElement("p");
    p.textContent = rotulo;
    t.append(p);
    for (const cor of ["#8b5cf6", "#2563eb", "#059669", "#db2777", "#ea580c", "#374151"]) {
      const b = document.createElement("button");
      b.style.cssText = `width:40px;height:40px;margin:4px;border-radius:50%;border:2px solid #fff;background:${cor}`;
      b.onclick = () => salvar({ [chave]: cor });
      t.append(b);
    }
  }
  const p = document.createElement("p");
  p.textContent = "Imagem de fundo";
  const arquivo = document.createElement("input");
  arquivo.type = "file";
  arquivo.accept = "image/*";
  arquivo.onchange = async () => {
    if (!arquivo.files[0]) return;
    const img = await createImageBitmap(arquivo.files[0]);
    const escala = Math.min(1, 900 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = img.width * escala;
    c.height = img.height * escala;
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    salvar({ fundo: c.toDataURL("image/jpeg", 0.7) });
  };
  const limpar = document.createElement("button");
  limpar.textContent = "Voltar ao padrão";
  limpar.style.cssText = "display:block;margin:24px auto;padding:12px 20px;border:0;border-radius:20px";
  limpar.onclick = () => { localStorage.removeItem("tema_" + id); aplicarTema(id); };
  t.append(p, arquivo, limpar);
}

// ===== Foto em círculo + mídias da conversa =====
export async function abrirMidias(conversa, meuUid, nome) {
  const t = tela(nome);
  const foto = document.createElement("div");
  foto.style.cssText = "width:120px;height:120px;margin:auto;border-radius:50%;background:#8b5cf6 center/cover;line-height:120px;font-size:44px";
  foto.textContent = nome.charAt(0).toUpperCase();
  const grade = document.createElement("div");
  grade.style.cssText = "display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:24px";
  t.append(foto, grade);
  if (conversa.type === "dm") {
    const outro = conversa.participants.find(u => u !== meuUid);
    getDoc(doc(db, "publicUsers", outro)).then(s => {
      const url = s.data()?.photoURL;
      if (url) { foto.textContent = ""; foto.style.backgroundImage = `url("${url}")`; }
    });
  }
  const s = await getDocs(query(collection(db, "conversations", conversa.id, "messages"), where("type", "==", "image")));
  const fotos = s.docs.map(d => d.data()).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  const semFigurinhas = fotos.filter(m => !m.sticker);
  if (!semFigurinhas.length) grade.textContent = "Nenhuma mídia ainda.";
  for (const m of semFigurinhas) {
    const img = document.createElement("img");
    img.src = m.imageURL;
    img.style.cssText = "width:100%;aspect-ratio:1;object-fit:cover";
    img.onclick = () => window.open(m.imageURL, "_blank");
    grade.append(img);
  }
}

// ===== Foto ao lado de cada comentário =====
const fotos = new Map();
export function fotoNoComentario(item, comment) {
  const foto = document.createElement("div");
  foto.style.cssText = "float:left;width:34px;height:34px;margin-right:10px;border-radius:50%;background:#8b5cf6 center/cover;color:#fff;text-align:center;line-height:34px";
  foto.textContent = String(comment.displayName || "U").charAt(0).toUpperCase();
  item.prepend(foto);
  item.style.overflow = "hidden";
  if (!fotos.has(comment.uid)) fotos.set(comment.uid, getDoc(doc(db, "publicUsers", comment.uid)).then(s => s.data()?.photoURL));
  fotos.get(comment.uid).then(url => {
    if (url) { foto.textContent = ""; foto.style.backgroundImage = `url("${url}")`; }
  }).catch(() => {});
}

// ===== Feed em tela cheia =====
export function ativarTelaCheia(feed) {
  const css = document.createElement("style");
  css.textContent = `
  .tela-cheia{position:fixed!important;inset:0;z-index:9000;margin:0!important;max-width:none!important;overflow-y:auto;scroll-snap-type:y mandatory;background:#000;color:#fff;display:block!important}
  .tela-cheia .post-card{position:relative;height:100%;margin:0!important;border:0;border-radius:0;background:#000;color:#fff;scroll-snap-align:start;scroll-snap-stop:always;overflow:hidden;display:flex;flex-direction:column;justify-content:center}
  .tela-cheia .post-card *{color:#fff}
  .tela-cheia .post-image,.tela-cheia .scroll-video{width:100%!important;max-height:65vh!important;object-fit:contain}
  .tela-cheia .post-action-buttons{position:absolute;right:8px;bottom:110px;display:flex;flex-direction:column;gap:14px;z-index:2}
  .tela-cheia .comments-panel{position:absolute;left:0;right:0;bottom:0;max-height:50%;overflow:auto;background:#000d;z-index:3}
  .fechar-cheia{position:fixed;top:14px;left:14px;z-index:9001;border:0;border-radius:20px;padding:8px 14px;background:#000a;color:#fff}`;
  document.head.append(css);
  let marca, voltar;
  function abrir(card) {
    marca = document.createComment("feed");
    feed.before(marca);
    document.body.append(feed);
    feed.classList.add("tela-cheia");
    voltar = document.createElement("button");
    voltar.className = "fechar-cheia";
    voltar.textContent = "‹ Voltar";
    voltar.onclick = () => {
      feed.classList.remove("tela-cheia");
      marca.replaceWith(feed);
      voltar.remove();
    };
    document.body.append(voltar);
    feed.querySelectorAll(".post-card").forEach(c => {
      if (!c.querySelector(".post-card-text") || c.querySelector(".ler-mais")) return;
      const mais = document.createElement("button");
      mais.className = "ler-mais";
      mais.textContent = "Ler mais";
      mais.onclick = () => { mais.textContent = c.classList.toggle("aberta") ? "Ler menos" : "Ler mais"; };
      c.append(mais);
    });
    card.scrollIntoView();
  }
  feed.addEventListener("click", e => {
    const card = e.target.closest(".post-card");
    if (!card) return;
    if (!feed.classList.contains("tela-cheia")) {
      if (e.target.matches(".post-image,.scroll-video")) {
        abrir(card);
        const v = card.querySelector("video");
        if (v) { v.muted = false; v.play().catch(() => {}); e.stopPropagation(); }
      }
    }
  }, true);
}

// ===== Compartilhar para conversas e grupos =====
export async function compartilharNoChat(post, outrosApps) {
  const eu = auth.currentUser;
  const t = tela("Enviar para");
  const botao = texto => {
    const b = document.createElement("button");
    b.textContent = texto;
    b.style.cssText = "display:block;width:100%;margin:8px 0;padding:14px;border:0;border-radius:14px;background:#2a2438;color:#fff";
    t.append(b);
    return b;
  };
  botao("Outros apps…").onclick = () => { t.remove(); outrosApps(); };
  const s = await getDocs(query(collection(db, "conversations"), where("participants", "array-contains", eu.uid)));
  const meuNome = (await getDoc(doc(db, "publicUsers", eu.uid))).data()?.displayName || "Usuário";
  for (const d of s.docs) {
    const c = d.data();
    if (c.hiddenFor?.includes(eu.uid)) continue;
    const outro = c.participants.find(u => u !== eu.uid);
    const b = botao(c.type === "group" ? c.name || "Grupo" : c.participantsData?.[outro]?.displayName || "Usuário");
    b.onclick = async () => {
      b.disabled = true;
      const imagem = post.imageUrls?.[0] || post.images?.[0]?.url;
      const texto = [`Publicação de ${post.displayName || "alguém"}`, post.text, post.videoUrl].filter(Boolean).join("\n");
      const tipo = imagem ? "image" : "text";
      try {
        const lote = writeBatch(db);
        lote.set(doc(collection(db, "conversations", d.id, "messages")), {
          senderId: eu.uid, senderName: meuNome, type: tipo, text: texto,
          ...(imagem ? { imageURL: imagem } : {}),
          createdAt: serverTimestamp(), readBy: [eu.uid], edited: false
        });
        const mudancas = {
          lastMessage: { text: "Publicação compartilhada", senderId: eu.uid, type: tipo, createdAt: serverTimestamp() },
          updatedAt: serverTimestamp(), hiddenFor: [], [`unreadCount.${eu.uid}`]: 0
        };
        for (const u of c.participants) if (u !== eu.uid) mudancas[`unreadCount.${u}`] = increment(1);
        lote.update(doc(db, "conversations", d.id), mudancas);
        await lote.commit();
        b.textContent += " ✓ enviado";
      } catch {
        b.disabled = false;
        b.textContent += " (não foi possível)";
      }
    };
  }
}

// ===== Figurinhas (salvas neste aparelho) =====
const salvas = () => { try { return JSON.parse(localStorage.getItem("figurinhas")) || []; } catch { return []; } };
const guardar = f => localStorage.setItem("figurinhas",
  JSON.stringify([f, ...salvas().filter(x => x.url !== f.url)].slice(0, 200)));

export function abrirFigurinhas(enviar) {
  const t = tela("Figurinhas");
  const criar = document.createElement("input");
  criar.type = "file";
  criar.accept = "image/*";
  const aviso = document.createElement("p");
  aviso.textContent = "Escolha uma imagem acima para criar uma figurinha.";
  const grade = document.createElement("div");
  grade.style.cssText = "display:grid;grid-template-columns:repeat(4,1fr);gap:8px";
  const adicionar = f => {
    const img = document.createElement("img");
    img.src = f.url;
    img.style.cssText = "width:100%;aspect-ratio:1;object-fit:contain";
    img.onclick = () => { t.remove(); enviar(f); };
    grade.append(img);
    return img;
  };
  salvas().forEach(adicionar);
  criar.onchange = async () => {
    if (!criar.files[0]) return;
    aviso.textContent = "Criando...";
    try {
      const img = await createImageBitmap(criar.files[0]);
      const escala = 512 / Math.max(img.width, img.height);
      const c = document.createElement("canvas");
      c.width = c.height = 512;
      const w = img.width * escala, h = img.height * escala;
      c.getContext("2d").drawImage(img, (512 - w) / 2, (512 - h) / 2, w, h);
      const dados = new FormData();
      dados.append("file", await new Promise(r => c.toBlob(r, "image/png")), "figurinha.png");
      dados.append("upload_preset", "merusocial");
      dados.append("folder", "meru");
      const res = await (await fetch("https://api.cloudinary.com/v1_1/jvyomask/image/upload", { method: "POST", body: dados })).json();
      if (!res.secure_url) throw new Error();
      const f = { url: res.secure_url, criador: auth.currentUser.uid };
      guardar(f);
      grade.prepend(adicionar(f));
      aviso.textContent = "Criada! Toque nela para enviar.";
    } catch {
      aviso.textContent = "Não foi possível criar.";
    }
  };
  t.append(criar, aviso, grade);
}

export function criarFigurinha(url, criador) {
  const img = document.createElement("img");
  img.src = url;
  img.style.cssText = "display:block;width:140px;height:140px;object-fit:contain";
  img.onclick = e => {
    e.stopPropagation();
    const t = tela("Figurinha");
    const grande = img.cloneNode();
    grande.style.cssText = "width:240px;max-width:80%;margin:auto;display:block";
    t.append(grande);
    const botao = (texto, acao) => {
      const b = document.createElement("button");
      b.textContent = texto;
      b.style.cssText = "display:block;margin:14px auto;width:70%;padding:14px;border:0;border-radius:20px;background:#8b5cf6;color:#fff";
      b.onclick = () => acao(b);
      t.append(b);
    };
    botao("Salvar", b => { guardar({ url, criador }); b.textContent = "Salva ✓"; });
    botao("Ver criador", async () => {
      const perfil = (await getDoc(doc(db, "publicUsers", criador))).data();
      if (perfil && !perfil.private) return location.href = "explorar.html?u=" + encodeURIComponent(criador);
      const aviso = tela(perfil ? "Perfil privado" : "Perfil não encontrado");
      const ok = document.createElement("button");
      ok.textContent = "Ok";
      ok.style.cssText = "padding:12px 40px;border:0;border-radius:20px";
      ok.onclick = () => aviso.remove();
      aviso.append(ok);
    });
  };
  return img;
}
