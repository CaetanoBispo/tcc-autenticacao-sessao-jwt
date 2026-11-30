
import http from 'k6/http';
import { check } from 'k6';
import { Trend } from 'k6/metrics';
import exec from 'k6/execution';
import { htmlReport } from 'https://raw.githubusercontent.com/benc-uk/k6-reporter/main/dist/bundle.js';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const TAXA = parseInt(__ENV.TAXA || '200', 10);
const IDENTIDADES = parseInt(__ENV.IDENTIDADES || '160', 10);
const VUS_DISPONIVEIS = parseInt(__ENV.VUS_DISPONIVEIS || '256', 10);
const NOME = __ENV.NOME || 'sessao-v2';

const profileDuration = new Trend('session_profile_duration', true);
const profileReceiving = new Trend('session_profile_receiving', true);

export const options = {
  scenarios: {
    carga_constante: {
      executor: 'constant-arrival-rate',
      rate: TAXA,
      timeUnit: '1s',
      duration: '30s',
      preAllocatedVUs: VUS_DISPONIVEIS,
      maxVUs: VUS_DISPONIVEIS,
    },
  },

  thresholds: {
    http_req_failed: ['rate==0'],
    checks: ['rate==1'],
  },

  summaryTrendStats: [
    'avg',
    'min',
    'med',
    'max',
    'p(90)',
    'p(95)',
    'p(99)'
  ],
};

export function setup() {
  const cookies = [];

  for (let i = 0; i < IDENTIDADES; i++) {
    const usuarioTesteId = i + 1;
    const jar = new http.CookieJar();

    const resposta = http.post(
      `${BASE_URL}/session/login`,
      JSON.stringify({ usuarioTesteId }),
      {
        headers: {
          'Content-Type': 'application/json',
        },
        jar: jar,
        tags: {
          tipo: 'preparacao_login',
        },
      }
    );

    if (resposta.status !== 200) {
      throw new Error(
        `Falha no login de Sessao ${usuarioTesteId}: HTTP ${resposta.status}`
      );
    }

    const cookie = resposta.cookies['connect.sid']?.[0]?.value;

    if (!cookie) {
      throw new Error(
        `Cookie nao recebido para o usuario ${usuarioTesteId}`
      );
    }

    cookies.push(cookie);
  }

  if (new Set(cookies).size !== IDENTIDADES) {
    throw new Error('Foram encontradas sessoes duplicadas');
  }

  return { cookies };
}

export default function (dados) {
  const indice = (exec.vu.idInTest - 1) % IDENTIDADES;
  const cookie = dados.cookies[indice];

  if (!cookie) {
    throw new Error(
      'Cookie nao encontrado para VU ' + exec.vu.idInTest
    );
  }

  const params = {
    cookies: {
      'connect.sid': {
        value: cookie,
        replace: true,
      },
    },
    tags: {
      tipo: 'perfil',
    },
  };

  const resProfile = http.get(
    `${BASE_URL}/session/profile`,
    params
  );

  profileDuration.add(resProfile.timings.duration);
  profileReceiving.add(resProfile.timings.receiving);

  check(resProfile, {
    'Acesso ao Perfil de Sessao autorizado': (r) => r.status === 200,
  });
}

export function handleSummary(data) {
  const { setup_data, ...dadosSemCredenciais } = data;

  const resultado = {
    ...dadosSemCredenciais,
    parametros_tcc: {
      mecanismo: 'Sessao',
      taxa_programada: TAXA,
      duracao_segundos: 30,
      identidades: IDENTIDADES,
      vus_disponiveis: VUS_DISPONIVEIS,
      iteracoes_descartadas:
        data.metrics?.dropped_iterations?.values?.count ?? 0,
    },
  };

  return {
    [`resultados/${NOME}.html`]: htmlReport(dadosSemCredenciais),
    [`resultados/${NOME}.json`]: JSON.stringify(resultado, null, 2),
  };
}
