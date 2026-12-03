'use strict';
// Stub @nestjs/swagger for Jest — decorators are metadata-only, irrelevant to e2e behavior
const noop = () => () => {};
module.exports = {
  ApiTags: noop,
  ApiOperation: noop,
  ApiBody: noop,
  ApiProduces: noop,
  ApiQuery: noop,
  ApiResponse: noop,
  ApiProperty: noop,
  SwaggerModule: { createDocument: () => ({}), setup: () => {} },
  DocumentBuilder: class {
    setTitle() { return this; }
    setDescription() { return this; }
    setVersion() { return this; }
    addTag() { return this; }
    addServer() { return this; }
    build() { return {}; }
  },
};
