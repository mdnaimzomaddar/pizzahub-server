# PizzaHub Server

REST API for the PizzaHub pizza ordering platform, built with Express.js and MongoDB.

## Live Links

- **Live Server:** https://pizzahub-server-cyan.vercel.app
- **Live Site:** https://pizzahub-client-omega.vercel.app/
- **Client Repository:** https://github.com/mdnaimzomaddar/pizzahub-client
- **Server Repository:** https://github.com/mdnaimzomaddar/pizzahub-server

## Features

- Public menu API with search, filter and price sorting
- JWT verification middleware and role-based access control (admin, vendor, customer)
- Resource ownership checks before every update or delete
- Server-side validation of all request data
- Order rules: only approved items, no ordering own items, no duplicate active orders, only pending orders can be accepted, rejected or cancelled
- Free plan limit of 3 active items for vendors
- Stripe Checkout session creation and a signature-verified webhook for Premium activation, renewal and expiration
- Admin APIs for items, users (block or unblock) and read-only transactions

## Technology Stack

- express
- cors
- dotenv
- mongodb
- jose (JWT verification)
- stripe
- nodemon (development)


## API Overview

| Route | Access |
|---|---|
| `GET /api/menu`, `GET /api/menu/featured`, `GET /api/menu/:id` | Public |
| `GET /api/me`, `/api/profile` | Any logged-in user |
| `/api/vendor/items` | Vendor |
| `/api/vendor-orders` | Vendor |
| `/api/payment/*` | Vendor |
| `/api/orders`, `/api/favorites` | Customer |
| `/api/admin/*` | Admin |
| `/api/stats/*` | Role based |
| `POST /api/webhook` | Stripe only (signature verified) |

## Challenge Implementation

### Advanced search and sorting

`GET /api/menu?search=&category=&location=&sort=` builds a MongoDB filter from the query parameters. `search` and `location` use an escaped, case-insensitive regex. `sort` accepts `price_asc` or `price_desc`. Only `approved` items are returned.

### JWT middleware flow

```
Request with Authorization: Bearer <token>
   -> verifyToken: verify signature (JWKS), issuer, audience, expiry
   -> load user from the database (real role, blocked status)
   -> blocked user: 403
   -> requireRole(...): wrong role: 403
   -> route handler
```

Invalid, missing or expired tokens return `401`.