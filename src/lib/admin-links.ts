export const adminCrmHref = '/admin/crm';

export function adminAccountHref(id?: string, query?: string) {
  const path = adminCrmHref + '/users' + (id ? '/' + encodeURIComponent(id) : '');
  return query ? path + '?q=' + encodeURIComponent(query) : path;
}
