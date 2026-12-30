FROM golang:1.25-alpine AS build

WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/portsim-api ./cmd/api \
    && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/portsim-seed ./cmd/seed

FROM alpine:3.22
RUN apk add --no-cache ca-certificates wget tzdata
COPY --from=build /out/portsim-api /usr/local/bin/portsim-api
COPY --from=build /out/portsim-seed /usr/local/bin/portsim-seed
EXPOSE 8080
ENTRYPOINT ["portsim-api"]
