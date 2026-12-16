const COLORS = ['#A8C638', '#F2B134', '#5BB5A2', '#E58F65', '#8FA5E8', '#D98BB8'];
export const initials = (name: string) => { const p = name.trim().split(/\s+/).filter(Boolean); return ((p[0]?.[0] ?? '?') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); };
/** Same name always gets the same colour, so a person is recognisable at a glance. */
export const avatarColor = (name: string) => { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };
