import express from 'express';
import axios from 'axios';
import db from './db.js';
import { connectToBroker, publishMessage } from './broker.js';

const app = express();
app.use(express.json());

// RabbitMQ
connectToBroker().catch(err => console.error('Broker init error', err));

// Create order
app.post('/', async (req, res) => {
  try {
    // TODO: Implement order creation with the following steps:
    // 1. Validate request body:
    const { productId, quantity } = req.body;
    //    - Check productId exists
    if (!productId) return res.status(400).json({ error: 'productId required' });
    //    - Check quantity is positive
    if (!quantity || quantity <= 0) return res.status(400).json({ error: 'quantity must be positive' });
    
    // 2. Call product service to verify product exists:
    let product;
    try {
      //    - Use axios to GET product details
      const response = await axios.get(`http://product-service:8002/${productId}`, { timeout: 5000 });
      product = response.data;
    } catch (err) {
      //    - Handle timeouts and errors
      console.error('Product service error:', err.message);
      return res.status(404).json({ error: 'Product not found or service unavailable' });
    }
    
    // 3. Insert order into database:
    const result = await db.query(
      'INSERT INTO orders (product_id, quantity, status) VALUES ($1, $2, $3) RETURNING *',
      [productId, quantity, 'PENDING']
    );
    const order = result.rows[0];
    //    - Add to orders table with PENDING status
    
    // 4. Publish order.created event to message broker:
    await publishMessage('orders', {
      type: 'order.created',
      //    - Include order id, product details, quantity
      orderId: order.id,
      productId,
      quantity,
      productTitle: product.title
    });
    
    // 5. Return success response with order details
    res.status(201).json(order);
  } catch (err) {
    console.error('Create order error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// List orders
app.get('/', async (_req, res) => {
  const r = await db.query('SELECT * FROM orders ORDER BY id DESC');
  res.json(r.rows);
});

// Get order by id
app.get('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const r = await db.query('SELECT * FROM orders WHERE id = $1', [id]);
  if (r.rows.length === 0) return res.status(404).json({ error: 'Order not found' });
  res.json(r.rows[0]);
});

const PORT = 8003;
app.listen(PORT, () => console.log(`Order Service running on ${PORT}`));
