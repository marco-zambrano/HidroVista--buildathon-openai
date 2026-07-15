# React + Supabase Auth

Proyecto React mínimo con registro, inicio y cierre de sesión mediante Supabase Auth.

## Configuración

1. Instala las dependencias con `npm install`.
2. Copia `.env.example` como `.env.local`.
3. En Supabase Dashboard, abre **Project Settings → API** y completa:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` (la clave pública/publicable; nunca la `service_role`).
4. En **Authentication → URL Configuration**, añade la URL local que uses (por ejemplo, `http://localhost:5173`) a las Redirect URLs.
5. Ejecuta `npm run dev`.

El registro usa correo y contraseña. Con la confirmación de email activada (predeterminada en proyectos alojados), el usuario deberá confirmar su correo antes de iniciar sesión.
