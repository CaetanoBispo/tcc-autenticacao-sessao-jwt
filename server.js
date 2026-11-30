
const express = require('express');
const session = require('express-session');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || 'segredo_sessao_tcc_dev';
const JWT_SECRET = process.env.JWT_SECRET || 'segredo_jwt_tcc_dev';
const SESSION_STORE = process.env.SESSION_STORE || 'memory';
const BENCHMARK_MODE = process.env.BENCHMARK_MODE === 'true';

let store;
let redisClient;

if (SESSION_STORE === 'redis') {
  const { createClient } = require('redis');
  const { RedisStore } = require('connect-redis');

  redisClient = createClient({
    url: `redis://${process.env.REDIS_HOST || 'localhost'}:${process.env.REDIS_PORT || 6379}`
  });

  redisClient.on('error', (err) => {
    console.error('Erro no Redis Client:', err);
  });

  redisClient
    .connect()
    .then(() => console.log('Conectado ao Redis com sucesso!'))
    .catch(console.error);

  store = new RedisStore({ client: redisClient });
}

console.log(`Store de sessao: ${SESSION_STORE}`);
console.log(`Modo benchmark: ${BENCHMARK_MODE}`);

function obterUsuario(req, res) {
  const id = req.body?.usuarioTesteId;

  if (id === undefined) {
    return { id: 1, name: 'UsuarioTCC' };
  }

  if (!BENCHMARK_MODE) {
    res.status(403).json({
      message: 'Modo benchmark desabilitado'
    });
    return null;
  }

  if (!Number.isSafeInteger(id) || id < 1 || id > 10000) {
    res.status(400).json({
      message: 'Identificador de teste invalido'
    });
    return null;
  }

  return {
    id,
    name: `UsuarioTCC-${String(id).padStart(5, '0')}`
  };
}

app.use(
  '/session',
  session({
    store,
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    rolling: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      maxAge: 86400000
    }
  })
);

app.post('/session/login', (req, res) => {
  const usuario = obterUsuario(req, res);

  if (!usuario) return;

  req.session.user = usuario;

  return res.status(200).json({
    message: 'Login por Sessao realizado!'
  });
});

app.get('/session/profile', (req, res) => {
  if (req.session && req.session.user) {
    return res.status(200).json({
      user: req.session.user
    });
  }

  return res.status(401).json({
    message: 'Nao autorizado (Sem sessao ativa)'
  });
});

app.post('/session/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({
        message: 'Erro ao encerrar a sessao'
      });
    }

    res.clearCookie('connect.sid', {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: false
    });

    return res.status(200).json({
      message: 'Sessao encerrada com sucesso'
    });
  });
});

app.post('/jwt/login', (req, res) => {
  const usuario = obterUsuario(req, res);

  if (!usuario) return;

  const token = jwt.sign(usuario, JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '1h'
  });

  return res.status(200).json({ token });
});

app.get('/jwt/profile', (req, res) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({
      message: 'Nao autorizado (Sem token informado)'
    });
  }

  jwt.verify(
    token,
    JWT_SECRET,
    { algorithms: ['HS256'] },
    (err, user) => {
      if (err) {
        return res.status(403).json({
          message: 'Token invalido ou expirado'
        });
      }

      return res.status(200).json({
        user: {
          id: user.id,
          name: user.name
        }
      });
    }
  );
});

app.post('/jwt-cookie/login', (req, res) => {
  const usuario = obterUsuario(req, res);

  if (!usuario) return;

  const token = jwt.sign(usuario, JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '1h'
  });

  res.cookie('jwt_tcc_httponly', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: false,
    maxAge: 3600000,
    path: '/'
  });

  return res.status(200).json({
    message: 'Login JWT com cookie HttpOnly realizado!'
  });
});

app.get('/jwt-cookie/profile', (req, res) => {
  const cookie = (req.headers.cookie || '')
    .split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith('jwt_tcc_httponly='));

  const token = cookie
    ? cookie.substring('jwt_tcc_httponly='.length)
    : null;

  if (!token) {
    return res.status(401).json({
      message: 'Nao autorizado (Sem cookie JWT)'
    });
  }

  try {
    const user = jwt.verify(token, JWT_SECRET, {
      algorithms: ['HS256']
    });

    return res.status(200).json({
      user: {
        id: user.id,
        name: user.name
      }
    });
  } catch (err) {
    return res.status(403).json({
      message: 'Token invalido ou expirado'
    });
  }
});

function redisDisponivel(res) {
  if (!redisClient || !redisClient.isReady) {
    res.status(503).json({
      message: 'Redis indisponivel'
    });
    return false;
  }

  return true;
}

function validarTokenBlocklist(req, res) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.substring(7)
    : null;

  if (!token) {
    res.status(401).json({
      message: 'Nao autorizado (Sem token informado)'
    });
    return null;
  }

  try {
    const usuario = jwt.verify(token, JWT_SECRET, {
      algorithms: ['HS256'],
      audience: 'tcc-blocklist',
      issuer: 'tcc-benchmark'
    });

    if (!usuario.jti || !usuario.exp) {
      throw new Error('JWT sem identificador ou expiracao');
    }

    return usuario;
  } catch (err) {
    res.status(403).json({
      message: 'Token invalido ou expirado'
    });
    return null;
  }
}

app.post('/jwt-blocklist/login', (req, res) => {
  if (!redisDisponivel(res)) return;

  const usuario = obterUsuario(req, res);

  if (!usuario) return;

  const token = jwt.sign(usuario, JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '1h',
    jwtid: crypto.randomUUID(),
    audience: 'tcc-blocklist',
    issuer: 'tcc-benchmark'
  });

  return res.status(200).json({
    token
  });
});

app.get('/jwt-blocklist/profile', async (req, res) => {
  const usuario = validarTokenBlocklist(req, res);

  if (!usuario) return;
  if (!redisDisponivel(res)) return;

  try {
    const chave = `jwt:blocklist:${usuario.jti}`;
    const revogado = await redisClient.exists(chave);

    if (revogado) {
      return res.status(403).json({
        message: 'JWT revogado'
      });
    }

    return res.status(200).json({
      user: {
        id: usuario.id,
        name: usuario.name
      }
    });
  } catch (err) {
    console.error('Erro na consulta da blocklist:', err);

    return res.status(503).json({
      message: 'Falha ao verificar revogacao no Redis'
    });
  }
});

app.post('/jwt-blocklist/logout', async (req, res) => {
  const usuario = validarTokenBlocklist(req, res);

  if (!usuario) return;
  if (!redisDisponivel(res)) return;

  const agora = Math.floor(Date.now() / 1000);
  const ttl = usuario.exp - agora;

  if (ttl <= 0) {
    return res.status(403).json({
      message: 'Token expirado'
    });
  }

  try {
    const chave = `jwt:blocklist:${usuario.jti}`;

    await redisClient.set(chave, '1', {
      EX: ttl
    });

    return res.status(200).json({
      message: 'JWT revogado com sucesso'
    });
  } catch (err) {
    console.error('Erro ao revogar JWT:', err);

    return res.status(503).json({
      message: 'Falha ao registrar revogacao no Redis'
    });
  }
});

app.get('/debug/memory', (req, res) => {
  const m = process.memoryUsage();
  const mb = (n) => Math.round((n / 1024 / 1024) * 100) / 100;

  res.json({
    rss_mb: mb(m.rss),
    heapUsed_mb: mb(m.heapUsed),
    heapTotal_mb: mb(m.heapTotal)
  });
});

app.listen(PORT, () => {
  console.log(`Servidor de Benchmark rodando na porta ${PORT}`);
});
