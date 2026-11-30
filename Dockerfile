# Usa a imagem oficial e leve do Node.js
FROM node:22-alpine

# Define a pasta de trabalho dentro do contentor
WORKDIR /usr/src/app

# Copia os ficheiros de dependências
COPY package*.json ./

# Instala as dependências dentro do contentor (versões exatas do package-lock.json)
RUN npm ci --omit=dev

# Copia todo o código da API para dentro do contentor
COPY . .

# Expõe a porta 3000
EXPOSE 3000

# Comando para iniciar o servidor
CMD ["node", "server.js"]