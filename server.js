// ═══════════════════════════════════════════════════════════
// ListaLeads — Servidor de Licenças
// Deploy: Render.com (free tier) + Upstash Redis
// ═══════════════════════════════════════════════════════════

const express = require('express');
const cors    = require('cors');
const { Redis } = require('@upstash/redis');

const app  = express();
const PORT = process.env.PORT || 3000;

// ── Configurações ──────────────────────────────────────────
// TROQUE pela sua chave secreta — qualquer string aleatória
// Ex: gere em https://passwordsgenerator.net/
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || 'troque-esta-chave-secreta-123';

// ── Conexão com Upstash Redis (banco persistente) ──────────
const redis = new Redis({
    url:   process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

// ── Utilitários ────────────────────────────────────────────
async function loadDB() {
    try {
          const data = await redis.get('licenses');
          return data || {};
    } catch(e) {
          console.error('[DB] Erro ao carregar:', e.message);
          return {};
    }
}

async function saveDB(db) {
    try {
          await redis.set('licenses', JSON.stringify(db));
    } catch(e) {
          console.error('[DB] Erro ao salvar:', e.message);
    }
}

function normalizeEmail(email) {
    return (email || '').toLowerCase().trim();
}

// ── Middlewares ─────────────────────────────────────────────
app.use(cors());
app.use(express.json());

// ── Health check (mantém servidor acordado no Render) ──────
app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── Verificar licença (chamado pela extensão) ──────────────
// GET /verify?email=usuario@email.com&key=WEBHOOK_SECRET
app.get('/verify', async (req, res) => {
    const email = normalizeEmail(req.query.email);
    const key   = req.query.key;

          if (!email) {
                return res.json({ valid: false, message: 'Email não informado.' });
          }

          // Chave de acesso — evita abuso da rota pública
          if (key !== WEBHOOK_SECRET) {
                return res.status(403).json({ valid: false, message: 'Não autorizado.' });
          }

          const db      = await loadDB();
    const license = db[email];

          if (!license) {
                return res.json({ valid: false, message: 'Licença não encontrada.' });
          }

          // Verifica se assinatura está ativa
          if (license.status !== 'active') {
                return res.json({ valid: false, message: `Licença ${license.status}.` });
          }

          // Verifica validade (para planos anuais)
          if (license.expires_at) {
                const now     = new Date();
                const expires = new Date(license.expires_at);
                if (now > expires) {
                        db[email].status = 'expired';
                        await saveDB(db);
                        return res.json({ valid: false, message: 'Licença expirada. Renove em listaleads.com.br' });
                }
          }

          // ── Device lock ──
          const device_id = req.query.device_id || '';

          if (!license.device_id) {
                // Primeiro acesso — registra este dispositivo
      db[email].device_id = device_id;
                db[email].device_at = new Date().toISOString();
                await saveDB(db);
                console.log(`[VERIFY] ✅ ${email} — primeiro dispositivo registrado`);
          } else if (device_id && license.device_id !== device_id) {
                // Dispositivo diferente — bloqueia
      console.log(`[VERIFY] ❌ ${email} — dispositivo não autorizado`);
                return res.json({
                        valid: false,
                        message: 'Esta licença já está ativa em outro dispositivo. Entre em contato para transferir.'
                });
          }

          console.log(`[VERIFY] ✅ ${email} — válido`);
    return res.json({
          valid:      true,
          email:      email,
          name:       license.name || '',
          plan:       license.plan || 'anual',
          expires_at: license.expires_at || null
    });
});

// ── Webhook Kiwify (recebe compra/cancelamento) ────────────
// Configure no Kiwify: POST https://seu-servidor.render.com/webhook/kiwify
app.post('/webhook/kiwify', async (req, res) => {
    const body = req.body;

           // Log para depuração
           console.log('[WEBHOOK] Recebido:', JSON.stringify(body, null, 2));

           // Extrai dados do payload do Kiwify
           const status    = body.order_status || body.status || '';
    const email     = normalizeEmail(body?.Customer?.email || body?.customer?.email || body?.email || '');
    const name      = body?.Customer?.name || body?.customer?.name || '';
    const productId = body?.Product?.id   || body?.product?.id   || '';

           if (!email) {
                 console.warn('[WEBHOOK] Email não encontrado no payload');
                 return res.json({ ok: false, message: 'Email não encontrado' });
           }

           const db = await loadDB();

           // Calcula expiração (1 ano a partir de hoje)
           const expiresAt = new Date();
    expiresAt.setFullYear(expiresAt.getFullYear() + 1);

           if (status === 'paid' || status === 'approved' || status === 'active') {
                 // Nova compra ou renovação
      db[email] = {
              email,
              name,
              status:     'active',
              plan:       'anual',
              product_id: productId,
              created_at: db[email]?.created_at || new Date().toISOString(),
              updated_at: new Date().toISOString(),
              expires_at: expiresAt.toISOString()
      };
                 console.log(`[WEBHOOK] ✅ Ativado: ${email}`);

           } else if (status === 'refunded' || status === 'chargedback' || status === 'cancelled') {
                 // Reembolso ou cancelamento
      if (db[email]) {
              db[email].status     = 'cancelled';
              db[email].updated_at = new Date().toISOString();
      }
                 console.log(`[WEBHOOK] ❌ Cancelado: ${email} (${status})`);

           } else {
                 console.log(`[WEBHOOK] Status ignorado: ${status} para ${email}`);
           }

           await saveDB(db);
    res.json({ ok: true });
});

// ── Rota admin — lista todas as licenças (protegida) ───────
// GET /admin/licenses?key=WEBHOOK_SECRET
app.get('/admin/licenses', async (req, res) => {
    if (req.query.key !== WEBHOOK_SECRET) {
          return res.status(403).json({ error: 'Não autorizado' });
    }
    const db   = await loadDB();
    const list = Object.values(db).sort((a, b) =>
          new Date(b.created_at) - new Date(a.created_at)
                                          );
    res.json({ total: list.length, licenses: list });
});

// ── Rota admin — resetar dispositivo (permite trocar de máquina) ──
// POST /admin/reset-device { key, email }
app.post('/admin/reset-device', async (req, res) => {
    const { key, email } = req.body;
    if (key !== WEBHOOK_SECRET) return res.status(403).json({ error: 'Não autorizado' });
    const db = await loadDB();
    const em = (email || '').toLowerCase().trim();
    if (!db[em]) return res.json({ error: 'Licença não encontrada' });
    delete db[em].device_id;
    delete db[em].device_at;
    db[em].updated_at = new Date().toISOString();
    await saveDB(db);
    console.log(`[ADMIN] Device reset: ${em}`);
    res.json({ ok: true, message: `Dispositivo resetado para ${em}` });
});

// ── Rota admin — ativar/desativar manualmente ──────────────
// POST /admin/set { key, email, status, name, expires_at }
app.post('/admin/set', async (req, res) => {
    const { key, email, status, name, expires_at } = req.body;
    if (key !== WEBHOOK_SECRET) {
          return res.status(403).json({ error: 'Não autorizado' });
    }
    const db = await loadDB();
    const em = normalizeEmail(email);
    if (!em) return res.json({ error: 'Email obrigatório' });

           db[em] = {
                 email:      em,
                 name:       name       || db[em]?.name       || '',
                 status:     status     || 'active',
                 plan:       'anual',
                 created_at: db[em]?.created_at || new Date().toISOString(),
                 updated_at: new Date().toISOString(),
                 expires_at: expires_at || db[em]?.expires_at || null
           };
    await saveDB(db);
    console.log(`[ADMIN] Set ${em} → ${status}`);
    res.json({ ok: true, license: db[em] });
});

// ── Inicia servidor ────────────────────────────────────────
app.listen(PORT, () => {
    console.log(`✅ ListaLeads License Server rodando na porta ${PORT}`);
    console.log(`   Health:  GET  /health`);
    console.log(`   Verify:  GET  /verify?email=X&key=Y`);
    console.log(`   Webhook: POST /webhook/kiwify`);
    console.log(`   Admin:   GET  /admin/licenses?key=Y`);
});
