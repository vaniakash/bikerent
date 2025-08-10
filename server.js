import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { MongoClient, ServerApiVersion, ObjectId } from 'mongodb';
import 'dotenv/config';

const app = express(); // ✅ pehle yeh likho
const PORT = process.env.PORT || 5000;

// __dirname in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Middleware
app.use(cors());
app.use(express.json());

// Serve public folder
app.use(express.static(path.join(__dirname, 'public')));

// MongoDB URI
const uri = `mongodb+srv://byteverse09:${process.env.DB_PASSWORD}@clusterbikke.b4p62n7.mongodb.net/?retryWrites=true&w=majority&appName=Clusterbikke`;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

async function run() {
  try {
    await client.connect();
    console.log("✅ MongoDB Connected");

    const db = client.db("bike-rental");
    const bikes = db.collection("bikes");

    // Homestay DB and collections
    const homestayDb = client.db("homestay");
    const homestayRooms = homestayDb.collection("rooms");
    const homestayBookings = homestayDb.collection("bookings");

    // ensure a default homestay capacity exists
    await homestayRooms.updateOne(
      { key: "default" },
      { $setOnInsert: { key: "default", totalRooms: 5, createdAt: new Date() } },
      { upsert: true }
    );

    // GET all bikes
    app.get('/bikes', async (req, res) => {
      const allBikes = await bikes.find().toArray();
      res.json(allBikes);
    });

    // ADD a bike
    app.post('/bikes', async (req, res) => {
      const newBike = { ...req.body, createdAt: new Date() };
      const result = await bikes.insertOne(newBike);
      res.json({ insertedId: result.insertedId });
    });

    // DELETE a bike
    app.delete('/bikes/:id', async (req, res) => {
      const result = await bikes.deleteOne({ _id: new ObjectId(req.params.id) });
      res.json(result);
    });

    // UPDATE a bike
    app.put('/bikes/:id', async (req, res) => {
      const updatedData = { $set: req.body };
      const result = await bikes.updateOne({ _id: new ObjectId(req.params.id) }, updatedData);
      res.json(result);
    });

    // -------------------------------------------------
    // Homestay endpoints
    // -------------------------------------------------
    // Get homestay config
    app.get('/homestay/config', async (req, res) => {
      const config = await homestayRooms.findOne({ key: 'default' });
      res.json({ totalRooms: config?.totalRooms ?? 0 });
    });

    // Update homestay total rooms
    app.put('/homestay/config', async (req, res) => {
      const totalRooms = parseInt(req.body?.totalRooms);
      if (!Number.isFinite(totalRooms) || totalRooms < 0) {
        return res.status(400).json({ error: 'Invalid totalRooms' });
      }
      await homestayRooms.updateOne(
        { key: 'default' },
        { $set: { totalRooms, updatedAt: new Date() } },
        { upsert: true }
      );
      res.json({ ok: true });
    });

    // Check availability per day for a date range [start, end)
    app.get('/homestay/availability', async (req, res) => {
      try {
        const { start, end } = req.query;
        if (!start || !end) return res.status(400).json({ error: 'Provide start and end (YYYY-MM-DD)' });

        const startDate = new Date(`${start}T00:00:00.000Z`);
        const endDate = new Date(`${end}T00:00:00.000Z`);
        if (!(endDate > startDate)) return res.status(400).json({ error: 'end must be after start' });

        const config = (await homestayRooms.findOne({ key: 'default' })) || { totalRooms: 0 };

        const overlapping = await homestayBookings
          .find({
            checkIn: { $lt: endDate },
            checkOut: { $gt: startDate },
          })
          .toArray();

        const availability = [];
        for (let d = new Date(startDate); d < endDate; d = new Date(d.getTime() + 24 * 60 * 60 * 1000)) {
          const dayStart = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
          const dayEnd = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1));
          const bookingsForDay = overlapping.filter((b) => b.checkIn < dayEnd && b.checkOut > dayStart);
          const reservedRooms = bookingsForDay.reduce((sum, b) => sum + (b.rooms || 1), 0);
          const availableRooms = Math.max(0, (config.totalRooms || 0) - reservedRooms);
          availability.push({ date: dayStart.toISOString().slice(0, 10), availableRooms });
        }

        res.json({ totalRooms: config.totalRooms || 0, availability });
      } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Failed to compute availability' });
      }
    });

    // Book if available across the whole range [start, end)
    app.post('/homestay/book', async (req, res) => {
      try {
        const { name, start, end, rooms } = req.body || {};
        const roomsRequested = parseInt(rooms ?? 1);
        if (!name || !start || !end || !Number.isFinite(roomsRequested) || roomsRequested <= 0) {
          return res.status(400).json({ error: 'name, start, end, rooms are required' });
        }
        const startDate = new Date(`${start}T00:00:00.000Z`);
        const endDate = new Date(`${end}T00:00:00.000Z`);
        if (!(endDate > startDate)) return res.status(400).json({ error: 'end must be after start' });

        const config = (await homestayRooms.findOne({ key: 'default' })) || { totalRooms: 0 };

        const overlapping = await homestayBookings
          .find({ checkIn: { $lt: endDate }, checkOut: { $gt: startDate } })
          .toArray();

        // Verify enough rooms for each day
        for (let d = new Date(startDate); d < endDate; d = new Date(d.getTime() + 24 * 60 * 60 * 1000)) {
          const dayStart = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
          const dayEnd = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1));
          const bookingsForDay = overlapping.filter((b) => b.checkIn < dayEnd && b.checkOut > dayStart);
          const reservedRooms = bookingsForDay.reduce((sum, b) => sum + (b.rooms || 1), 0);
          if (reservedRooms + roomsRequested > (config.totalRooms || 0)) {
            return res.status(409).json({ error: 'Not enough rooms on one or more selected dates' });
          }
        }

        const bookingDoc = {
          name,
          rooms: roomsRequested,
          checkIn: startDate,
          checkOut: endDate,
          createdAt: new Date(),
          status: 'confirmed',
        };
        const result = await homestayBookings.insertOne(bookingDoc);
        res.json({ ok: true, bookingId: result.insertedId });
      } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Booking failed' });
      }
    });

    // Start server
    const server = app.listen(PORT, () => console.log(`🚀 Server running on http://localhost:${PORT}`));

    process.on('SIGINT', async () => {
      console.log('SIGINT signal received: closing MongoDB connection');
      await client.close();
      server.close(() => {
        console.log('Server stopped');
        process.exit(0);
      });
    });

  } catch (err) {
    console.error("❌ Error:", err);
    await client.close();
    process.exit(1);
  }
}

run();
