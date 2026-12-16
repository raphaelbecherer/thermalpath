import asyncio
from pathlib import Path

from app.config import Settings
from app.ogn_client import OgnClient, login_line

FIXTURE = Path(__file__).parent / "fixtures" / "sample_beacons.txt"


def test_login_line_is_read_only_with_a_range_filter():
    s = Settings(callsign="TPRELAY", filter_lat=47.8, filter_lon=13.6, filter_radius_km=250)
    assert login_line(s) == (
        "user TPRELAY pass -1 vers thermalpath-relay 0.1 filter r/47.8000/13.6000/250\r\n"
    )


def test_client_logs_in_and_feeds_lines_from_a_fake_aprs_server():
    async def scenario():
        received: list[str] = []
        logins: list[bytes] = []

        async def handle(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
            logins.append(await reader.readline())
            writer.write(FIXTURE.read_bytes())
            await writer.drain()
            writer.close()

        server = await asyncio.start_server(handle, "127.0.0.1", 0)
        port = server.sockets[0].getsockname()[1]
        client = OgnClient(Settings(ogn_host="127.0.0.1", ogn_port=port), received.append)
        task = asyncio.create_task(client.run())
        for _ in range(100):
            if len(received) >= 13:
                break
            await asyncio.sleep(0.02)
        task.cancel()
        server.close()
        return logins, received, client

    logins, received, client = asyncio.run(scenario())
    assert logins[0].startswith(b"user TPRELAY pass -1 ")
    assert len(received) == 13
    assert received[2].startswith("FLRDDA5BA>")
    assert client.lines >= 13
