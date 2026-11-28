
const ID = 'obsidian_id';
const REFRESH = 'obsidian_refresh';
const WEEK = 7 * 24 * 60 * 60;

export type Account = {
  uid: string;
  email: string;
};

type Tokens = {
  idToken: string;
  refreshToken: string;
  expiresIn: number;
};

class AuthError extends Error {
  constructor(public code: string, public status: number) {
    super(code);
  }
}

export function authConfigured() {
  return Boolean(process.env.FIREBASE_API_KEY?.trim());
}

function apiKey() {
  if (!authConfigured()) {
    throw new AuthError('NOT_CONFIGURED', 503);
  }

  return encodeURIComponent(
    process.env.FIREBASE_API_KEY!.trim()
  );
}

async function firebase(
  url: string,
  body: Record<string, unknown> | URLSearchParams
) {
  const form = body instanceof URLSearchParams;
  let response: Response;

  try {
    response = await fetch(url, {
      method: 'POST',
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
      headers: {
        'Content-Type': form
          ? 'application/x-www-form-urlencoded'
          : 'application/json',
      },
      body: form ? body : JSON.stringify(body),
    });
  } catch {
    console.error('Firebase connection failed');
    throw new AuthError('UNAVAILABLE', 503);
  }

  const data = await response.json().catch(() => null);

  if (!response.ok || !data) {
    const message = String(data?.error?.message || '');
    const rawCode = message.split(' : ')[0].trim();

    const details = Array.isArray(data?.error?.details)
      ? data.error.details
      : [];

    const reason = details.find(
      (item: any) =>
        typeof item?.reason === 'string' &&
        /^[A-Z0-9_]+$/.test(item.reason)
    )?.reason;

    const code = /^[A-Z0-9_]+$/.test(rawCode)
      ? rawCode
      : reason || 'UNKNOWN_FIREBASE_ERROR';

    console.error('Firebase Auth Error:', {
      status: response.status,
      code,
      reason: reason || null,
    });

    if (response.status >= 500 || !data) {
      throw new AuthError('UNAVAILABLE', 503);
    }

    if (
      response.status === 429 ||
      code === 'TOO_MANY_ATTEMPTS_TRY_LATER'
    ) {
      throw new AuthError('RATE_LIMIT', 429);
    }

    throw new AuthError(code, 400);
  }

  return data;
}

function accounts(
  action: string,
  body: Record<string, unknown>
) {
  return firebase(
    `https://identitytoolkit.googleapis.com/v1/accounts:${action}?key=${apiKey()}`,
    body
  );
}

function tokens(data: any, refresh = false): Tokens {
  const idToken = refresh
    ? data.id_token
    : data.idToken;

  const refreshToken = refresh
    ? data.refresh_token
    : data.refreshToken;

  const expiresIn = Number(
    refresh ? data.expires_in : data.expiresIn
  );

  if (
    typeof idToken !== 'string' ||
    typeof refreshToken !== 'string' ||
    !Number.isFinite(expiresIn) ||
    expiresIn <= 0
  ) {
    throw new AuthError('UNAVAILABLE', 503);
  }

  return {
    idToken,
    refreshToken,
    expiresIn,
  };
}

function readCookie(request: Request, name: string) {
  const value = (request.headers.get('cookie') || '')
    .split(';')
    .map(s => s.trim())
    .find(s => s.startsWith(name + '='));

  if (!value) return '';

  try {
    return decodeURIComponent(
      value.slice(name.length + 1)
    );
  } catch {
    return '';
  }
}

function cookie(
  name: string,
  value: string,
  maxAge: number
) {
  const secure =
    process.env.NODE_ENV === 'production'
      ? '; Secure'
      : '';

  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(maxAge)}${secure}`;
}

function setSession(
  response: Response,
  session: Tokens
) {
  response.headers.append(
    'Set-Cookie',
    cookie(
      ID,
      session.idToken,
      Math.min(session.expiresIn, 3600)
    )
  );

  response.headers.append(
    'Set-Cookie',
    cookie(REFRESH, session.refreshToken, WEEK)
  );

  return response;
}

function clearSession(response: Response) {
  response.headers.append(
    'Set-Cookie',
    cookie(ID, '', 0)
  );

  response.headers.append(
    'Set-Cookie',
    cookie(REFRESH, '', 0)
  );

  return response;
}

export function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
    },
  });
}

export function sameOrigin(request: Request) {
  return (
    request.headers.get('origin') ===
    new URL(request.url).origin
  );
}

async function lookup(
  idToken: string
): Promise<Account> {
  const data = await accounts('lookup', {
    idToken,
  });

  const user = data.users?.[0];

  if (
    !user ||
    user.disabled ||
    typeof user.localId !== 'string' ||
    typeof user.email !== 'string'
  ) {
    throw new AuthError('INVALID_AUTH', 400);
  }

  return {
    uid: user.localId,
    email: user.email,
  };
}

const invalidSession = new Set([
  'INVALID_ID_TOKEN',
  'TOKEN_EXPIRED',
  'INVALID_REFRESH_TOKEN',
  'INVALID_GRANT',
  'USER_DISABLED',
  'USER_NOT_FOUND',
  'INVALID_AUTH',
  'PROJECT_NUMBER_MISMATCH',
  'MISSING_REFRESH_TOKEN',
]);

function isInvalidSession(error: unknown) {
  return (
    error instanceof AuthError &&
    invalidSession.has(error.code)
  );
}

export async function verifyAccount(
  request: Request
): Promise<Account | null> {
  const id = readCookie(request, ID);

  if (!id) return null;

  try {
    return await lookup(id);
  } catch (error) {
    if (isInvalidSession(error)) return null;
    throw error;
  }
}

async function restoreSession(request: Request) {
  const current = await verifyAccount(request);

  if (current) {
    return json({ user: current });
  }

  const refreshToken = readCookie(request, REFRESH);

  if (!refreshToken) {
    return clearSession(json({ user: null }));
  }

  try {
    const data = await firebase(
      `https://securetoken.googleapis.com/v1/token?key=${apiKey()}`,
      new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      })
    );

    const fresh = tokens(data, true);
    const user = await lookup(fresh.idToken);

    return setSession(json({ user }), fresh);
  } catch (error) {
    if (isInvalidSession(error)) {
      return clearSession(json({ user: null }));
    }

    throw error;
  }
}

function authError(error: unknown) {
  if (!(error instanceof AuthError)) {
    console.error('Unexpected authentication error');

    return json(
      {
        error: 'Сервис авторизации временно недоступен.',
      },
      503
    );
  }

  const messages: Record<string, string> = {
    NOT_CONFIGURED:
      'Firebase не подключён. Добавьте FIREBASE_API_KEY в настройки сервера.',

    UNAVAILABLE:
      'Firebase временно недоступен. Повторите попытку.',

    RATE_LIMIT:
      'Слишком много попыток. Попробуйте позже.',

    CONFIGURATION_NOT_FOUND:
      'Firebase Authentication не настроен.',

    OPERATION_NOT_ALLOWED:
      'В Firebase необходимо включить вход по Email/Password.',

    ADMIN_ONLY_OPERATION:
      'Регистрация пользователей отключена в Firebase.',

    WEAK_PASSWORD:
      'Пароль слишком простой. Используйте не менее 8 символов.',

    PASSWORD_DOES_NOT_MEET_REQUIREMENTS:
      'Пароль не соответствует требованиям Firebase.',

    INVALID_EMAIL:
      'Проверьте адрес электронной почты.',

    EMAIL_EXISTS:
      'Аккаунт уже существует. Попробуйте войти или восстановить пароль.',

    INVALID_PASSWORD:
      'Неверная почта или пароль.',

    EMAIL_NOT_FOUND:
      'Неверная почта или пароль.',

    INVALID_LOGIN_CREDENTIALS:
      'Неверная почта или пароль.',

    USER_DISABLED:
      'Не удалось войти в аккаунт.',

    API_KEY_INVALID:
      'Проверьте FIREBASE_API_KEY в настройках сервера.',

    API_KEY_SERVICE_BLOCKED:
      'API-ключ не имеет доступа к Firebase Authentication.',

    API_KEY_HTTP_REFERRER_BLOCKED:
      'Ограничения API-ключа блокируют серверный запрос.',

    API_KEY_IP_ADDRESS_BLOCKED:
      'IP-ограничения API-ключа блокируют запрос.',

    SERVICE_DISABLED:
      'Необходимый Google API отключён.',

    PERMISSION_DENIED:
      'Firebase отклонил запрос из-за настроек доступа.',
  };

  return json(
    {
      error:
        messages[error.code] ||
        'Не удалось выполнить запрос авторизации. Проверьте настройки Firebase.',
    },
    error.status
  );
}

export async function handleAuth(request: Request) {
  if (!sameOrigin(request)) {
    return json(
      {
        error: 'Запрос разрешён только с этого сайта.',
      },
      403
    );
  }

  if (
    !request.headers
      .get('content-type')
      ?.includes('application/json')
  ) {
    return json(
      { error: 'Ожидается JSON.' },
      415
    );
  }

  try {
    if (
      Number(
        request.headers.get('content-length') || 0
      ) > 4096
    ) {
      return json(
        { error: 'Запрос слишком большой.' },
        413
      );
    }

    const raw = await request.text();

    if (raw.length > 4096) {
      return json(
        { error: 'Запрос слишком большой.' },
        413
      );
    }

    let body: any;

    try {
      body = JSON.parse(raw);
    } catch {
      return json(
        { error: 'Некорректный JSON.' },
        400
      );
    }

    if (!body || typeof body !== 'object') {
      return json(
        { error: 'Некорректный запрос.' },
        400
      );
    }

    const { action } = body;

    if (action === 'logout') {
      return clearSession(json({ user: null }));
    }

    if (!authConfigured()) {
      throw new AuthError('NOT_CONFIGURED', 503);
    }

    if (action === 'session') {
      return await restoreSession(request);
    }

    if (
      !['login', 'register', 'reset'].includes(action)
    ) {
      return json(
        { error: 'Неизвестное действие.' },
        400
      );
    }

    const email =
      typeof body.email === 'string'
        ? body.email.trim()
        : '';

    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return json(
        {
          error: 'Введите корректную электронную почту.',
        },
        400
      );
    }

    if (action === 'reset') {
      try {
        await accounts('sendOobCode', {
          requestType: 'PASSWORD_RESET',
          email,
        });
      } catch (error) {
        if (
          !(error instanceof AuthError) ||
          ![
            'EMAIL_NOT_FOUND',
            'USER_DISABLED',
          ].includes(error.code)
        ) {
          throw error;
        }
      }

      return json({
        message:
          'Если аккаунт существует, на эту почту отправлена ссылка для смены пароля.',
      });
    }

    const password = body.password;

    if (
      typeof password !== 'string' ||
      password.length <
        (action === 'register' ? 8 : 1) ||
      password.length > 128
    ) {
      return json(
        {
          error:
            'Введите пароль (для регистрации — от 8 до 128 символов).',
        },
        400
      );
    }

    const data = await accounts(
      action === 'register'
        ? 'signUp'
        : 'signInWithPassword',
      {
        email,
        password,
        returnSecureToken: true,
      }
    );

    const session = tokens(data);
    const user = await lookup(session.idToken);

    return setSession(json({ user }), session);
  } catch (error) {
    return authError(error);
  }
}
