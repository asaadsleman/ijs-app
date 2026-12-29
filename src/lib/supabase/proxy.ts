import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // IMPORTANT: getUser() must be called to refresh the session.
  // Do not add code between createServerClient and getUser — auth breaks silently.
  const { data: { user } } = await supabase.auth.getUser()

  const publicPaths = ['/login', '/auth/callback']
  const isPublic = publicPaths.some(p => request.nextUrl.pathname.startsWith(p))

  if (!user && !isPublic) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  if (user && !isPublic) {
    const path = request.nextUrl.pathname

    const { data: staff } = await supabase
      .from('staff')
      .select('is_admin, instructor_subject, is_active')
      .eq('id', user.id)
      .maybeSingle()

    // Deactivated (or missing) staff: end the session and explain on /login.
    if (!staff || !staff.is_active) {
      await supabase.auth.signOut()
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      url.search = '?error=inactive'
      return redirectWithCookies(url, response)
    }

    // Temporary password set by an admin: must be replaced before anything else.
    const mustChangePassword = user.app_metadata?.must_change_password === true
    if (mustChangePassword && path !== '/account/password') {
      const url = request.nextUrl.clone()
      url.pathname = '/account/password'
      url.search = ''
      return redirectWithCookies(url, response)
    }

    const hasRole = staff.is_admin || staff.instructor_subject !== null

    if (!hasRole && path !== '/pending' && path !== '/account/password') {
      const url = request.nextUrl.clone()
      url.pathname = '/pending'
      url.search = ''
      return redirectWithCookies(url, response)
    }

    if (hasRole && path === '/pending') {
      const url = request.nextUrl.clone()
      url.pathname = '/'
      url.search = ''
      return redirectWithCookies(url, response)
    }

    if (path.startsWith('/admin') && !staff.is_admin) {
      const url = request.nextUrl.clone()
      url.pathname = '/'
      url.search = ''
      return redirectWithCookies(url, response)
    }
  }

  if (user && request.nextUrl.pathname === '/login') {
    const url = request.nextUrl.clone()
    url.pathname = '/'
    return redirectWithCookies(url, response)
  }

  return response
}

// Carry refreshed / cleared auth cookies over to a redirect response,
// otherwise a token refresh or sign-out done above is lost.
function redirectWithCookies(url: URL, from: NextResponse) {
  const redirect = NextResponse.redirect(url)
  from.cookies.getAll().forEach((c) => redirect.cookies.set(c))
  return redirect
}