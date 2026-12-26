import { cookies } from 'next/headers';
import { proxy } from '@/lib/session';

const handle = async (req, { params }) => proxy(req, await cookies(), (await params).path);
export { handle as GET, handle as POST };
