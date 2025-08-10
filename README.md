# Bike Rental + Homestay (Node + Express + MongoDB)

Single Node server hosts API and static frontend from `public`.

## Quick start

```bash
npm ci
npm run dev # runs on PORT=3001
# open http://localhost:3001
```

Set env variables (copy `.env.example` to `.env`):

```
DB_PASSWORD=your_mongodb_password_here
# optional
# PORT=3001
```

## Deploy (Render: one service for API + frontend)
- Push this repo to GitHub
- Create Web Service on Render
  - Build command: `npm ci`
  - Start command: `npm start`
  - Environment: add `DB_PASSWORD`
- Render will set `PORT` automatically. Frontend is served from `public`.

## Deploy (split: Backend on Render, Frontend on Vercel)
- Backend: same as above on Render
- Frontend: serve `public/` folder on Vercel
  - Update API base in `public/index.html` if you use a separate domain:
    ```html
    <script>
      const API_URL = "https://your-backend.onrender.com";
    </script>
    ```
- Ensure CORS is enabled (already enabled via `cors()`).

## APIs
- Bikes
  - GET `/bikes`
  - POST `/bikes`
  - PUT `/bikes/:id`
  - DELETE `/bikes/:id`
- Homestay
  - GET `/homestay/config`
  - PUT `/homestay/config` { totalRooms }
  - GET `/homestay/availability?start=YYYY-MM-DD&end=YYYY-MM-DD`
  - POST `/homestay/book` { name, start, end, rooms }

