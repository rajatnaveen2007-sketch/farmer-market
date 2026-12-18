# Local Farmer Market Information System

A website where buyers find farmer markets, compare produce prices and place pickup orders, and sellers manage produce, farmer details, market addresses and incoming orders. Built with HTML, CSS and JavaScript on the front end and Node.js with Express on the back end.

## Features
- Buyer site: search markets, "open today" tags, price and quantity table, "best price" tags, basket, place and track orders
- Seller site (password protected): add and remove produce, add, edit and remove farmers, edit market addresses, confirm orders and move them to ready and collected
- Orders reduce stock, and cancelling an order puts the stock back
- Each buyer sees only their own orders; sellers see all orders
- Scroll animations, including a cow that walks along the page as you scroll

## Run it on your computer
1. Install Node.js 18 or newer from nodejs.org
2. In this folder run:
   ```
   npm install
   npm start
   ```
3. Open http://localhost:3000

The seller password is `farmer123`. To change it, set `SELLER_PASSWORD` before starting, for example `SELLER_PASSWORD=mysecret npm start` (on Windows PowerShell: `$env:SELLER_PASSWORD="mysecret"; npm start`).

Data is saved in `data.json`, which is created on first run.

## Put it on GitHub
```
git init
git add .
git commit -m "Local Farmer Market Information System"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/farmer-market.git
git push -u origin main
```
Create the empty repository on github.com first. GitHub Pages only hosts static files, so it cannot run the Node.js back end. To show the live site, deploy the repository to a Node host such as Render, Railway or Fly.io (build command `npm install`, start command `npm start`, and set `SELLER_PASSWORD`). Free hosts may reset `data.json` when they restart, so use a hosted database for real use.

## Project files
- `server.js`: Express API and data storage
- `public/index.html`: the website
- `docs/farmer-market-presentation.pptx`: project presentation
- `c-version/farmer_market.c`: console version in C

## API
Public: `GET /api/data`, `POST /api/orders`, `GET /api/orders/mine?codes=`, `PUT /api/orders/:id/cancel`

Seller (header `x-seller-password`): `POST /api/seller/login`, `POST|DELETE /api/items`, `POST|PUT|DELETE /api/farmers`, `PUT /api/markets/:index`, `GET /api/orders`, `PUT /api/orders/:id/status`
