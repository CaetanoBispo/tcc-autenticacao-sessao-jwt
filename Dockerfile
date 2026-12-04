# Usa a imagem oficial e leve do Node.js com versão e digest fixados
FROM node:22.23.5-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a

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