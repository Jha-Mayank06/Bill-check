import { Role } from './api';

export function homeFor(role: Role) {
  return role === 'DRIVER' ? '/lots' : role === 'ADMIN' ? '/dashboard' : '/bills';
}
