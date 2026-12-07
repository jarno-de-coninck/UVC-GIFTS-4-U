export class OrderConsumer {
  handle(message: unknown): void {
    console.log('Received order:', message);
  }
}
