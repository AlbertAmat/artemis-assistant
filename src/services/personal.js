import { service, tool, URL_FIELD, list, bearer } from './kit.js';

export const PERSONAL = [
  service('paperless', 'Paperless-ngx', 'Personal', 'Scanned documents', [URL_FIELD('http://192.168.1.10:8000'), ['TOKEN', 'API token']], [
    tool('paperless_search', 'Searches documents in Paperless-ngx', [
      ['(?:busca(?:r|me)? (?:(?:el |la |los )?(?:documento|factura|recibo|contrato)s? )?(?:de |sobre )?(?<query>.+?) en paperless)'],
      ["(?:(?:busca|cerca)(?:r|'m)? (?:(?:el |la |els )?(?:document|factura|rebut|contracte)s? )?(?:de |sobre )?(?<query>.+?) (?:a|al) paperless)"],
      ['(?:(?:search|find)(?: for)? (?<query>.+?) in paperless)'],
    ], ['busca el seguro del coche en Paperless', "busca l'assegurança a Paperless", 'find the car insurance in Paperless'], async (ctx, { query }) => {
      const data = await ctx.json(`${ctx.c.URL}/api/documents/?${new URLSearchParams({ query, page_size: '5' })}`, { headers: { Authorization: `Token ${ctx.c.TOKEN}` } });
      return list(data.results.map((d) => `${String(d.created).slice(0, 10)} ${d.title}`), ctx.t('No encontrado.', "No s'ha trobat.", 'Not found.'));
    }, { parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] }, args: (groups) => ({ query: groups.query }) }),
  ]),

  service('miniflux', 'Miniflux', 'Personal', 'Unread articles', [URL_FIELD('http://192.168.1.10:8080'), ['API_KEY', 'API key']], [
    tool('miniflux_unread', 'Latest unread articles in Miniflux', [
      ['(?:(?:que )?articulos (?:tengo |hay )?(?:sin leer|pendientes|nuevos)|(?:que hay (?:de nuevo )?en )?miniflux)'],
      ["(?:(?:quins )?articles (?:tinc |hi ha )?(?:sense llegir|pendents|nous)|(?:que hi ha (?:de nou )?a )miniflux)"],
      ["(?:(?:any )?(?:unread|new) articles|what(?:'s| is) new (?:in|on) miniflux)"],
    ], ['artículos sin leer', 'articles sense llegir', 'unread articles'], async (ctx) => {
      const { total, entries } = await ctx.json(`${ctx.c.URL}/v1/entries?status=unread&limit=5&order=published_at&direction=desc`, { headers: { 'X-Auth-Token': ctx.c.API_KEY } });
      return entries.length ? `${ctx.t(`${total} sin leer.`, `${total} sense llegir.`, `${total} unread.`)}\n${entries.map((e) => `${e.feed.title}: ${e.title}`).join('\n')}`
        : ctx.t('No hay artículos sin leer.', 'No hi ha articles sense llegir.', 'No unread articles.');
    }),
  ]),

  service('mealie', 'Mealie', 'Home', 'Meal plan (v2 or later)', [URL_FIELD('http://192.168.1.10:9925'), ['TOKEN', 'API token']], [
    tool('mealie_today', "Today's meal plan in Mealie", [
      ['(?:que (?:hay|toca) (?:de |para )(?:comer|cenar)(?: hoy)?|que (?:comemos|cenamos)(?: hoy)?|menu de hoy)'],
      ['(?:que (?:hi ha|toca) (?:per )?(?:de )?(?:dinar|sopar|menjar)(?: avui)?|que (?:dinem|sopem|mengem)(?: avui)?|menu d\'avui)'],
      ["(?:what(?:'s| is) for (?:lunch|dinner)(?: today| tonight)?|what are we (?:eating|having)(?: today| tonight)?|today's menu)"],
    ], ['qué hay para cenar', 'què hi ha per sopar', "what's for dinner"], async (ctx) => {
      const today = await ctx.json(`${ctx.c.URL}/api/households/mealplans/today`, { headers: bearer(ctx.c.TOKEN) });
      return list(today.map((m) => `${m.entryType}: ${m.recipe?.name ?? m.title}`), ctx.t('No hay nada planificado.', 'No hi ha res planificat.', 'Nothing is planned.'));
    }),
  ]),

  service('grocy', 'Grocy', 'Home', 'Food stock', [URL_FIELD('http://192.168.1.10:9283'), ['API_KEY', 'API key']], [
    tool('grocy_stock', 'Products about to expire and missing in Grocy', [
      ['(?:que (?:esta )?(?:a punto de caducar|caduca pronto|va a caducar)|que (?:me )?falta(?: en (?:la )?(?:nevera|despensa))?|que hay que comprar)'],
      ['(?:que (?:esta )?(?:a punt de caducar|caduca aviat|caducara)|que (?:em )?falta(?: a (?:la )?(?:nevera|rebost))?|que cal comprar)'],
      ['(?:what(?:\'s| is) (?:about to expire|expiring(?: soon)?|missing(?: from the (?:fridge|pantry))?)|what do (?:i|we) need to buy)'],
    ], ['qué está a punto de caducar', 'què cal comprar', 'what is about to expire'], async (ctx) => {
      const s = await ctx.json(`${ctx.c.URL}/api/stock/volatile?due_soon_days=5`, { headers: { 'GROCY-API-KEY': ctx.c.API_KEY } });
      const names = (items) => items.slice(0, 8).map((i) => i.product?.name ?? i.name).join(', ') || ctx.t('nada', 'res', 'nothing');
      const due = [...(s.expired_products ?? []), ...(s.overdue_products ?? []), ...(s.due_products ?? [])];
      return ctx.t(`Caduca: ${names(due)}. Falta: ${names(s.missing_products ?? [])}.`, `Caduca: ${names(due)}. Falta: ${names(s.missing_products ?? [])}.`, `Expiring: ${names(due)}. Missing: ${names(s.missing_products ?? [])}.`);
    }),
  ]),
];
