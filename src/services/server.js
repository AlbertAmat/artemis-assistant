import { service, tool, URL_FIELD, list, bearer, percent } from './kit.js';

const firing = (ctx, names) => list([...new Set(names)].slice(0, 8), ctx.t('No hay alertas activas.', 'No hi ha alertes actives.', 'There are no active alerts.'));
const alerts = (name) => [
  [`(?:(?:que )?alertas (?:hay )?(?:en |de )|hay alertas en )${name}`],
  [`(?:(?:quines )?alertes (?:hi ha )?(?:a |de )|hi ha alertes a )${name}`],
  [`(?:(?:any|what) )?(?:${name} alerts|alerts (?:in|on|from) ${name})`],
];

export const SERVER = [
  service('portainer', 'Portainer', 'Server', 'Docker containers (read only)', [URL_FIELD('http://192.168.1.10:9000'), ['API_KEY', 'Access token']], [
    tool('portainer_containers', 'Docker containers that are running or stopped', [
      ['(?:(?:que|cuantos) contenedores (?:hay )?(?:parados|caidos|funcionando)?(?: hay)?|(?:como (?:estan|van) |estado de )los contenedores)'],
      ['(?:(?:quins|quants) contenidors (?:hi ha )?(?:aturats|caiguts|funcionant)?(?: hi ha)?|(?:com (?:estan|van) |estat dels )(?:els )?contenidors)'],
      ['(?:(?:which|how many) containers are (?:stopped|down|running)|container status|how are (?:the |my )?containers)'],
    ], ['qué contenedores hay parados', 'quins contenidors hi ha aturats', 'which containers are stopped'], async (ctx) => {
      const headers = { 'X-API-Key': ctx.c.API_KEY };
      let running = 0;
      const stopped = [];
      for (const { Id } of await ctx.json(`${ctx.c.URL}/api/endpoints`, { headers })) {
        for (const c of await ctx.json(`${ctx.c.URL}/api/endpoints/${Number(Id)}/docker/containers/json?all=1`, { headers })) {
          if (c.State === 'running') running++;
          else stopped.push(c.Names[0].replace(/^\//, ''));
        }
      }
      const names = stopped.slice(0, 8).join(', ') || ctx.t('ninguno', 'cap', 'none');
      return ctx.t(`${running} funcionando. Parados: ${names}.`, `${running} funcionant. Aturats: ${names}.`, `${running} running. Stopped: ${names}.`);
    }),
  ]),

  service('glances', 'Glances', 'Server', 'CPU, memory and disks', [URL_FIELD('http://192.168.1.10:61208')], [
    tool('glances_load', 'CPU, memory and disk usage from Glances', [
      ['(?:cuanta (?:cpu|memoria|ram) (?:se )?(?:esta )?(?:usando|usa|gastando)|uso de (?:la )?(?:cpu|memoria|ram|disco)|como (?:esta|va) (?:la )?(?:cpu|memoria|ram))'],
      ["(?:quanta (?:cpu|memoria|ram) (?:s'esta )?(?:fent servir|usant|gastant)|us de (?:la )?(?:cpu|memoria|ram|disc)|com (?:esta|va) (?:la )?(?:cpu|memoria|ram))"],
      ['(?:how much (?:cpu|memory|ram) is (?:being )?used|(?:cpu|memory|ram|disk) usage|server load)'],
    ], ['uso de la CPU', 'com està la memòria', 'CPU usage'], async (ctx) => {
      const [cpu, mem, fs] = await Promise.all(['cpu', 'mem', 'fs'].map((p) => ctx.json(`${ctx.c.URL}/api/4/${p}`)));
      const disks = fs.sort((a, b) => b.percent - a.percent).slice(0, 3).map((d) => `${d.mnt_point} ${percent(d.percent)}`).join(', ');
      return ctx.t(`CPU ${percent(cpu.total)}, memoria ${percent(mem.percent)}. Discos: ${disks}.`, `CPU ${percent(cpu.total)}, memòria ${percent(mem.percent)}. Discos: ${disks}.`, `CPU ${percent(cpu.total)}, memory ${percent(mem.percent)}. Disks: ${disks}.`);
    }),
  ]),

  service('prometheus', 'Prometheus', 'Server', 'Firing alerts', [URL_FIELD('http://192.168.1.10:9090')], [
    tool('prometheus_alerts', 'Alerts firing in Prometheus', alerts('prometheus'), ['alertas de Prometheus', 'alertes de Prometheus', 'Prometheus alerts'], async (ctx) => {
      const { data } = await ctx.json(`${ctx.c.URL}/api/v1/alerts`);
      return firing(ctx, data.alerts.filter((a) => a.state === 'firing').map((a) => [a.labels.alertname, a.labels.instance].filter(Boolean).join(' - ')));
    }),
  ]),

  service('grafana', 'Grafana', 'Server', 'Firing alerts', [URL_FIELD('http://192.168.1.10:3000'), ['TOKEN', 'Service account token']], [
    tool('grafana_alerts', 'Alerts firing in Grafana', alerts('grafana'), ['alertas de Grafana', 'alertes de Grafana', 'Grafana alerts'], async (ctx) => {
      const all = await ctx.json(`${ctx.c.URL}/api/alertmanager/grafana/api/v2/alerts`, { headers: bearer(ctx.c.TOKEN) });
      return firing(ctx, all.filter((a) => a.status?.state === 'active').map((a) => a.labels.alertname));
    }),
  ]),

  service('healthchecks', 'Healthchecks', 'Server', 'Cron job monitoring', [URL_FIELD('https://healthchecks.io'), ['API_KEY', 'Read-only API key']], [
    tool('healthchecks_status', 'Cron jobs that are failing in Healthchecks', [
      ['(?:(?:ha )?fall(?:ado|a) (?:algun|alguna) (?:cron|tarea)(?: programada)?|estado de (?:los crons|las tareas programadas|healthchecks))'],
      ['(?:(?:ha )?falla(?:t)? (?:algun|alguna) (?:cron|tasca)(?: programada)?|estat (?:dels crons|de les tasques programades|de healthchecks))'],
      ['(?:(?:did|has) any (?:cron job|cron|job) fail(?:ed)?|cron (?:job )?status|healthchecks status)'],
    ], ['ha fallado algún cron', 'ha fallat alguna tasca programada', 'did any cron job fail'], async (ctx) => {
      const { checks } = await ctx.json(`${ctx.c.URL}/api/v3/checks/`, { headers: { 'X-Api-Key': ctx.c.API_KEY } });
      const bad = checks.filter((c) => c.status === 'down' || c.status === 'grace').map((c) => `${c.name}: ${c.status}`);
      return list(bad, ctx.t(`Las ${checks.length} tareas van bien.`, `Les ${checks.length} tasques van bé.`, `All ${checks.length} jobs are fine.`));
    }),
  ]),

  service('gitea', 'Gitea / Forgejo', 'Server', 'Notifications and pull requests', [URL_FIELD('http://192.168.1.10:3000'), ['TOKEN', 'Access token']], [
    tool('gitea_notifications', 'Unread notifications in Gitea or Forgejo', [
      ['(?:(?:tengo |hay )?(?:notificaciones|avisos) (?:de|en) (?:gitea|forgejo|git)|(?:que hay de nuevo en )(?:gitea|forgejo))'],
      ['(?:(?:tinc |hi ha )?(?:notificacions|avisos) (?:de|a) (?:gitea|forgejo|git)|(?:que hi ha de nou a )(?:gitea|forgejo))'],
      ["(?:(?:any )?(?:gitea|forgejo|git) notifications|what(?:'s| is) new (?:in|on) (?:gitea|forgejo))"],
    ], ['notificaciones de Gitea', 'notificacions de Gitea', 'Gitea notifications'], async (ctx) => {
      const all = await ctx.json(`${ctx.c.URL}/api/v1/notifications?limit=8`, { headers: { Authorization: `token ${ctx.c.TOKEN}` } });
      return list(all.map((n) => `${n.repository.full_name}: ${n.subject.title}`), ctx.t('No hay notificaciones.', 'No hi ha notificacions.', 'No notifications.'));
    }),
  ]),
];
