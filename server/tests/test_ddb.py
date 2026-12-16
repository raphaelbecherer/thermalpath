from app.ddb import parse_ddb


def test_parse_ddb_not_tracked_devices():
    text = """{"devices":[
      {"device_type":"F","device_id":"dd1234","tracked":"Y","identified":"Y"},
      {"device_type":"F","device_id":"DD5678","tracked":"N","identified":"N"},
      {"device_type":"O","device_id":"ABCDEF","tracked":"N","identified":"Y"},
      {"device_id":"","tracked":"N"},
      "junk"
    ]}"""
    assert parse_ddb(text) == {"DD5678", "ABCDEF"}
    assert parse_ddb("[]") == set()
