FROM node:22-alpine

WORKDIR /usr/src/app

# modules rebuild only on dependency change
COPY package*.json ./
RUN npm ci

COPY . .

# user node reserves the right to draw with crayons on the photos
RUN mkdir /data && chown node:node /data

USER node
EXPOSE 8080

# args are passed to command in docker-compose.yml
CMD ["node", "main.js"]