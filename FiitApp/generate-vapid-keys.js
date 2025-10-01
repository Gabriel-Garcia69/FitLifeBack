const webpush = require('web-push');

const vapidKeys = webpush.generateVAPIDKeys();

console.log('VAPID Keys generadas:\n');
console.log('Public Key:', vapidKeys.publicKey);
console.log('\nPrivate Key:', vapidKeys.privateKey);
console.log('\nAgrega estas keys a tu archivo .env');